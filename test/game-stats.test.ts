import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase, checkStoredSidelineStats } from '../src/db-validation.ts';
import {
  parseGameState,
  parsePlayer,
  parsePlayerGameStats,
  parsePlayerSidelineStats,
  parseTeamGameStats,
} from '../src/football-entities.ts';
import { calculateGameStats, TYPESCRIPT_CALCULATORS } from '../src/game-stats.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildClosingGameFixture,
  buildOvertimeFinishFixture,
  buildPlayTypeGameFixture,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import {
  checkStatsRoundTrips,
  insertGameStats,
  insertUncheckedRow,
  type RoundTripCase,
  withStoredGame,
} from './support/stored-game.ts';

test('completed-Game summaries include the full Team Rosters and final and Period scores', () => {
  const fixture = buildClosingGameFixture();
  const template = fixture.players[0];
  fixture.players.push(
    parsePlayer({ ...template, playerId: 'pl9998' }),
    parsePlayer({ ...template, playerId: 'pl9999', teamId: 'KC' }),
  );
  const result = calculateGameStats(fixture);
  assert.equal(result.players.length, fixture.players.length - 1);
  assert.ok(result.players.some(p => p.playerId === 'pl9998'));
  assert.ok(!result.players.some(p => p.playerId === 'pl9999'));
  for (const player of result.players) {
    assert.equal(player.gameId, fixture.game.gameId);
    assert.equal(player.week, fixture.game.week);
    assert.notEqual(player.teamId, player.opponentTeamId);
    // The fixture's 11 Players of each Team take every snap; the added Player takes none.
    assert.equal(player.snaps, fixture.sidelineStats.find(count => count.playerId === player.playerId)?.snaps ?? 0);
    assert.equal(player.gamesPlayed, player.snaps > 0 ? 1 : 0);
  }
  assert.equal(result.teams.length, 2);
  assert.partialDeepStrictEqual(result.teams, [
    {
      gameId: fixture.game.gameId,
      week: fixture.game.week,
      teamId: fixture.game.homeTeamId,
      opponentTeamId: fixture.game.awayTeamId,
      points: 7,
      pointsQ1: 0,
      pointsQ2: 0,
      pointsQ3: 0,
      pointsQ4: 7,
      pointsOt: 0,
    },
    {
      gameId: fixture.game.gameId,
      week: fixture.game.week,
      teamId: fixture.game.awayTeamId,
      opponentTeamId: fixture.game.homeTeamId,
      points: 3,
      pointsQ1: 0,
      pointsQ2: 0,
      pointsQ3: 0,
      pointsQ4: 0,
      pointsOt: 0,
    },
  ]);
  assert.deepEqual(
    calculateGameStats({ ...fixture, players: [...fixture.players].reverse(), states: [...fixture.states].reverse() }),
    result,
  );
});

/** A first-and-10 completion for a touchdown: the passer and the receiver each earn a first down. */
function touchdownPassFixture() {
  return buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'touchdown'],
  });
}

test('Player Game Stats carry the Player First Downs of their Sideline Stats, 0 without a row', () => {
  const fixture = touchdownPassFixture();
  fixture.players.push(parsePlayer({ ...fixture.players[0], playerId: 'pl9998' }));
  const { players } = calculateGameStats(fixture);
  const credits = (playerId: string) => {
    const player = players.find(p => p.playerId === playerId);
    assert.ok(player, playerId);
    return [
      player.rushFirstDowns,
      player.passFirstDowns,
      player.receivingFirstDowns,
      player.rushFourthDownConversions,
      player.passFourthDownConversions,
      player.receivingFourthDownConversions,
    ];
  };
  assert.deepEqual(credits('pl1000'), [0, 1, 0, 0, 0, 0], 'the passer');
  assert.deepEqual(credits('pl1001'), [0, 0, 1, 0, 0, 0], 'the receiver');
  assert.deepEqual(credits('pl9998'), [0, 0, 0, 0, 0, 0], 'a Player with no Sideline Stats');
});

test('Sideline Stats parsing rejects a first-down count that is negative, fractional, or missing', () => {
  const [row] = touchdownPassFixture().sidelineStats;
  assert.ok(row);
  assert.deepEqual(parsePlayerSidelineStats(row), row);
  const keys = [
    'rushFirstDowns',
    'passFirstDowns',
    'receivingFirstDowns',
    'rushFourthDownConversions',
    'passFourthDownConversions',
    'receivingFourthDownConversions',
  ] as const;
  for (const key of keys)
    for (const value of [-1, 1.5, '1', null, undefined])
      assert.throws(() => parsePlayerSidelineStats({ ...row, [key]: value }), /Invalid/, `${key} ${String(value)}`);
});

dbTest('SQL takes Player First Downs from Sideline Stats, as TypeScript does', async () => {
  const fixture = touchdownPassFixture();
  await withStoredGame(fixture, async db => {
    const players = (
      await db.runAndReadAll(readFileSync('sql/stats/calculate-player-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    assert.deepEqual(players.map(parsePlayerGameStatsRow), calculateGameStats(fixture).players);
  });
});

dbTest('the stored-database check rejects Sideline Stats that disagree with the SQL Team first downs', async () => {
  const fixture = touchdownPassFixture();
  await withStoredGame(fixture, async db => {
    await checkStoredSidelineStats(db);
    await db.run("UPDATE fact_player_sideline_stats SET pass_first_downs = 0 WHERE player_id = 'pl1000'");
    await assert.rejects(checkStoredSidelineStats(db), /CLE's Player Passing First Downs add up to 0, not 1/);
    await db.run(
      "UPDATE fact_player_sideline_stats SET pass_first_downs = 1, rush_first_downs = 1 WHERE player_id = 'pl1000'",
    );
    await assert.rejects(checkStoredSidelineStats(db), /Rushing First Downs add up to 1, not 0/);
  });
});

dbTest('TypeScript and SQL summaries survive JSON and real DuckDB storage', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const fixture of [
    buildClosingGameFixture(),
    buildClosingGameFixture({ conversion: 'twoPointConversion' }),
    buildOvertimeFinishFixture(),
  ]) {
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

test('summaries reject incomplete records and duplicate roster identities', () => {
  const fixture = buildClosingGameFixture();
  assert.throws(
    () => calculateGameStats({ ...fixture, isComplete: false, states: fixture.states.filter(s => s.playId !== 999) }),
    /final Game State|final state/,
  );
  assert.throws(
    () => calculateGameStats({ ...fixture, players: [...fixture.players, fixture.players[0]] }),
    /Duplicate Player/,
  );
  assert.throws(
    () => calculateGameStats({ ...fixture, states: fixture.states.filter(s => s.playId !== 2) }),
    /Initial Game State/,
  );
});

dbTest('Period scoring uses boundary scores and stopped overtime can finish with time remaining', async () => {
  for (const period of ['Q1', 'Q2', 'Q3', 'Q4']) {
    const fixture = buildClosingGameFixture();
    fixture.states = fixture.states.map(s => parseGameState({ ...s, period: s.playId <= 3 ? period : 'Q4' }));
    const stats = calculateGameStats(fixture);
    const expected = new Map([
      ['Q1', [7, 0, 0, 0, 0]],
      ['Q2', [0, 7, 0, 0, 0]],
      ['Q3', [0, 0, 7, 0, 0]],
      ['Q4', [0, 0, 0, 7, 0]],
    ]);
    const home = stats.teams[0];
    assert.deepEqual([home.pointsQ1, home.pointsQ2, home.pointsQ3, home.pointsQ4, home.pointsOt], expected.get(period));
    await withStoredGame(fixture, async db => {
      const rows = (
        await db.runAndReadAll(readFileSync('sql/stats/calculate-team-game-stats.sql', 'utf8'))
      ).getRowObjectsJson();
      assert.deepEqual(rows.map(parseTeamGameStatsRow), stats.teams);
    });
  }
  const overtime = calculateGameStats(buildOvertimeFinishFixture());
  assert.equal(overtime.teams[0].points, 3);
  assert.equal(overtime.teams[0].pointsOt, 3);
  assert.equal(overtime.teams[0].pointsQ4, 0);
  const conversion = calculateGameStats(buildClosingGameFixture({ conversion: 'twoPointConversion' }));
  assert.equal(conversion.teams[0].points, 8);
  assert.equal(conversion.teams[0].pointsQ4, 8);
});

dbTest('stored summaries require complete, matching Games and full result coverage', async () => {
  const fixture = buildClosingGameFixture();
  await withStoredGame(fixture, async db => {
    const stats = calculateGameStats(fixture);
    await insertGameStats(db, stats);
    await checkStoredDatabase(db, TYPESCRIPT_CALCULATORS);
    await assert.rejects(db.run('UPDATE fact_team_game_stats SET week = 18'), /Constraint/);
    await db.run('UPDATE fact_team_game_stats SET points_q4 = 9');
    await assert.rejects(checkStoredDatabase(db, TYPESCRIPT_CALCULATORS), /Game Stats/);
    await db.run('DELETE FROM fact_team_game_stats');
    await assert.rejects(checkStoredDatabase(db, TYPESCRIPT_CALCULATORS), /Game Stats/);
  });
  await withStoredGame(fixture, async db => {
    await db.run('DELETE FROM fact_game_states WHERE play_id = 999');
    for (const file of ['player', 'team']) {
      assert.deepEqual(
        (await db.runAndReadAll(readFileSync(`sql/stats/calculate-${file}-game-stats.sql`, 'utf8'))).getRows(),
        [],
      );
    }
    const p = calculateGameStats(fixture).players[0];
    await insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(p) });
    await assert.rejects(checkStoredDatabase(db, TYPESCRIPT_CALCULATORS), /final state|final Game State/);
  });
});

dbTest('summary parsing and SQL enforce participation, score, key, and opponent constraints', async () => {
  const fixture = buildClosingGameFixture();
  const stats = calculateGameStats(fixture);
  const player = stats.players[0];
  const team = stats.teams[0];
  assert.equal(player.gamesPlayed, 1);
  // A Player with no snaps did not play the Game.
  for (const change of [{ snaps: 0 }, { gamesPlayed: 2 }, { week: 0 }, { teamId: player.opponentTeamId }])
    assert.throws(() => parsePlayerGameStats({ ...player, ...change }), /Invalid/);
  for (const change of [{ points: -1 }, { pointsOt: 1.5 }, { teamId: team.opponentTeamId }])
    assert.throws(() => parseTeamGameStats({ ...team, ...change }), /Invalid/);
  await withStoredGame(fixture, async db => {
    await insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(player) });
    await assert.rejects(
      insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(player) }),
      /Constraint/,
    );
    for (const change of [{ snaps: 0 }, { games_played: 2 }, { week: 0 }, { team_id: player.opponentTeamId }])
      await assert.rejects(
        insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(stats.players[1]), ...change }),
        /Constraint/,
      );
    await assert.rejects(
      insertUncheckedRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(team), points: -1 }),
      /Constraint/,
    );
  });
});
