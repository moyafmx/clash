import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseGameState, parsePlayer, parsePlayerGameStats, parseTeamGameStats } from '../src/model.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import { buildClosingGameFixture, buildOvertimeFinishFixture } from './support/game-fixtures.ts';
import { insertRow, withStoredGame } from './support/game-stats-db.ts';

test('completed-Game summaries include the full Team Rosters and final and Period scores', () => {
  const fixture = buildClosingGameFixture();
  const template = fixture.players[0];
  fixture.players.push(
    parsePlayer({ ...template, playerId: 'pl9998', injuryStatus: 'injured' }),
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
    assert.equal(
      player.gamesPlayed,
      ['pl1001', 'pl1100', 'pl1101', 'pl1003', 'pl1103', 'pl1006', 'pl1106'].includes(player.playerId) ? 1 : 0,
    );
    assert.equal(player.snaps, null);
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

test('TypeScript and SQL summaries survive JSON and real DuckDB storage', async () => {
  for (const fixture of [
    buildClosingGameFixture(),
    buildClosingGameFixture({ conversion: 'twoPointConversion' }),
    buildOvertimeFinishFixture(),
  ]) {
    const expected = calculateGameStats(fixture);
    await withStoredGame(fixture, async db => {
      const sqlPlayers = (
        await db.runAndReadAll(readFileSync('database/calculate-player-game-stats.sql', 'utf8'))
      ).getRowObjectsJson();
      const sqlTeams = (
        await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8'))
      ).getRowObjectsJson();
      assert.deepEqual(sqlPlayers.map(parsePlayerGameStatsRow), expected.players);
      assert.deepEqual(sqlTeams.map(parseTeamGameStatsRow), expected.teams);
      for (const row of sqlPlayers)
        await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(parsePlayerGameStatsRow(row)) });
      for (const row of sqlTeams)
        await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(parseTeamGameStatsRow(row)) });
      const players = (
        await db.runAndReadAll('SELECT * FROM fact_player_game_stats ORDER BY player_id')
      ).getRowObjectsJson();
      const teams = (await db.runAndReadAll('SELECT * FROM fact_team_game_stats ORDER BY team_id')).getRowObjectsJson();
      assert.deepEqual(
        players.map(parsePlayerGameStatsRow).map(playerGameStatsToRow),
        JSON.parse(JSON.stringify(expected.players.map(playerGameStatsToRow))),
      );
      assert.deepEqual(
        teams.map(parseTeamGameStatsRow).map(teamGameStatsToRow),
        expected.teams.map(teamGameStatsToRow).sort((a, b) => a.team_id.localeCompare(b.team_id)),
      );
      await checkStoredDatabase(db);
    });
  }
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

test('Period scoring uses boundary scores and stopped overtime can finish with time remaining', async () => {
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
        await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8'))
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

test('stored summaries require complete, matching Games and full result coverage', async () => {
  const fixture = buildClosingGameFixture();
  await withStoredGame(fixture, async db => {
    const stats = calculateGameStats(fixture);
    for (const p of stats.players) await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(p) });
    for (const t of stats.teams) await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(t) });
    await checkStoredDatabase(db);
    await db.run('UPDATE fact_team_game_stats SET week = 18');
    await assert.rejects(checkStoredDatabase(db), /Game Stats/);
    await db.run('UPDATE fact_team_game_stats SET week = ?', [fixture.game.week]);
    await db.run('UPDATE fact_team_game_stats SET points_q4 = 9');
    await assert.rejects(checkStoredDatabase(db), /Game Stats/);
    await db.run('DELETE FROM fact_team_game_stats');
    await assert.rejects(checkStoredDatabase(db), /Game Stats/);
  });
  await withStoredGame(fixture, async db => {
    await db.run('DELETE FROM fact_game_states WHERE play_id = 999');
    for (const file of ['player', 'team']) {
      assert.deepEqual(
        (await db.runAndReadAll(readFileSync(`database/calculate-${file}-game-stats.sql`, 'utf8'))).getRows(),
        [],
      );
    }
    const p = calculateGameStats(fixture).players[0];
    await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(p) });
    await assert.rejects(checkStoredDatabase(db), /final state|final Game State/);
  });
});

test('summary parsing and SQL enforce participation, score, key, and opponent constraints', async () => {
  const fixture = buildClosingGameFixture();
  const stats = calculateGameStats(fixture);
  const player = stats.players[0];
  const team = stats.teams[0];
  for (const change of [{ snaps: 1 }, { gamesPlayed: 2 }, { week: 0 }, { teamId: player.opponentTeamId }])
    assert.throws(() => parsePlayerGameStats({ ...player, ...change }), /Invalid/);
  for (const change of [{ points: -1 }, { pointsOt: 1.5 }, { teamId: team.opponentTeamId }])
    assert.throws(() => parseTeamGameStats({ ...team, ...change }), /Invalid/);
  await withStoredGame(fixture, async db => {
    await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(player) });
    await assert.rejects(insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(player) }), /Constraint/);
    for (const change of [{ snaps: 1 }, { games_played: 2 }, { week: 0 }, { team_id: player.opponentTeamId }])
      await assert.rejects(
        insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(stats.players[1]), ...change }),
        /Constraint/,
      );
    await assert.rejects(
      insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(team), points: -1 }),
      /Constraint/,
    );
  });
});
