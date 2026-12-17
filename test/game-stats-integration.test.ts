import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEvent, parseGame, parseGameState, parsePlay } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  playerSidelineStatsToRow,
  playToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildTurnoverSplitFixture,
  completeFixture,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import {
  checkStatsRoundTrips,
  insertUncheckedRow,
  insertUncheckedRows,
  type RoundTripCase,
  withStoredGame,
} from './support/stored-game.ts';

dbTest('mixed scoring, kicking, returns and defense produce independently expected completed-Game totals', async () => {
  const fixture = buildClosingGameFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams, [
    {
      teamId: 'CLE',
      points: 7,
      rushAttempts: 1,
      rushYards: 80,
      rushLong: 80,
      rushTouchdowns: 1,
      kickoffs: 1,
      kickReturns: 1,
      tacklesSolo: 2,
      xpAttempts: 1,
      xpMade: 1,
    },
    {
      teamId: 'NE',
      points: 3,
      rushAttempts: 1,
      rushYards: 8,
      rushLong: 8,
      rushTouchdowns: 0,
      kickoffs: 1,
      kickReturns: 1,
      tacklesSolo: 1,
      xpAttempts: 0,
      xpMade: 0,
    },
  ]);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1001'),
    { rushYards: 80, rushLong: 80, rushTouchdowns: 1 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1100'),
    { rushYards: 8, rushLong: 8 },
  );
  assert.deepEqual(
    stats.players.map(p => p.playerId),
    fixture.players.map(p => p.playerId).sort(),
  );
  assert.equal(stats.teams.length, 2);
  for (const player of stats.players) {
    // The fixture's 11 Players of each Team take every snap; the added Player takes none.
    assert.equal(player.snaps, fixture.sidelineStats.find(count => count.playerId === player.playerId)?.snaps ?? 0);
    assert.equal(player.gamesPlayed, player.snaps > 0 ? 1 : 0);
  }
  assert.deepEqual(
    calculateGameStats({
      ...fixture,
      events: [...fixture.events].reverse(),
      plays: [...fixture.plays].reverse(),
      players: [...fixture.players].reverse(),
      states: [...fixture.states].reverse(),
    }),
    stats,
  );
  await checkStatsRoundTrips([fixture]);
});

dbTest('mixed Game rows reconcile every shared additive metric with summed Player credit', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const fixture of [
    buildClosingGameFixture(),
    buildTurnoverSplitFixture(),
    buildTurnoverSplitFixture({ firstType: 'punt' }),
    buildTurnoverSplitFixture({ firstType: 'fieldGoal' }),
    buildPenaltyGameFixture(),
    buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'pass',
      branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    }),
  ]) {
    const stats = calculateGameStats(fixture);
    const players = stats.players.map(playerGameStatsToRow);
    for (const team of stats.teams.map(teamGameStatsToRow)) {
      for (const [metric, total] of Object.entries(team)) {
        if (metric.endsWith('_long')) continue;
        const assigned = players
          .filter(p => p.team_id === team.team_id)
          .map(p => Object.entries(p).find(([key]) => key === metric)?.[1]);
        if (!assigned.length || !assigned.every(value => typeof value === 'number')) continue;
        if (['week'].includes(metric)) continue;
        assert.equal(
          total,
          assigned.reduce((sum, value) => sum + value, 0),
          `${team.team_id} ${metric}`,
        );
      }
      assert.equal(
        team.pass_yards,
        players.filter(p => p.team_id === team.team_id).reduce((sum, p) => sum + p.receiving_yards, 0),
      );
      assert.equal(
        team.pass_completions,
        players.filter(p => p.team_id === team.team_id).reduce((sum, p) => sum + p.receptions, 0),
      );
    }
    assert.deepEqual(calculateGameStats(fixture), stats);
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest(
  'SQL statistics isolate Leagues sharing a Game ID and a Scheduled Game and exclude other Season Players',
  async () => {
    const first = buildClosingGameFixture();
    const original = buildTurnoverSplitFixture();
    const identity = { gameId: first.game.gameId, leagueId: 'OTHER-LEAGUE', seasonId: first.game.seasonId };
    const second = {
      ...original,
      game: parseGame({ ...first.game, ...identity }),
      plays: original.plays.map(p => parsePlay({ ...p, ...identity })),
      events: original.events.map(e => parseEvent({ ...e, ...identity })),
      states: original.states.map(s => parseGameState({ ...s, ...identity })),
    };
    completeFixture(second);
    const expected = [first, second]
      .sort((a, b) => a.game.leagueId.localeCompare(b.game.leagueId))
      .map(records => calculateGameStats(records));
    await withStoredGame(first, async db => {
      await insertUncheckedRow(db, 'dim_seasons', { season_id: 'OTHER-SEASON' });
      await db.run(
        `INSERT INTO dim_players
      SELECT * REPLACE ('OTHER-SEASON' AS season_id)
      FROM dim_players WHERE season_id = ? AND player_id = 'pl1001'`,
        [first.game.seasonId],
      );
      await insertUncheckedRow(db, 'dim_leagues', { league_id: second.game.leagueId, season_id: second.game.seasonId });
      await insertUncheckedRow(db, 'dim_games', { ...gameToRow(second.game) });
      await insertUncheckedRows(
        db,
        'fact_plays',
        second.plays.map(p => ({ ...playToRow(p) })),
      );
      await insertUncheckedRows(
        db,
        'fact_events',
        second.events.map(e => ({ ...eventToRow(e) })),
      );
      await insertUncheckedRows(
        db,
        'fact_game_states',
        second.states.map(s => ({ ...gameStateToRow(s) })),
      );
      await insertUncheckedRows(
        db,
        'fact_player_sideline_stats',
        second.sidelineStats.map(count => ({ ...playerSidelineStatsToRow(count) })),
      );
      for (let repetition = 0; repetition < 2; repetition++) {
        const players = (await db.runAndReadAll(readFileSync('sql/stats/calculate-player-game-stats.sql', 'utf8')))
          .getRowObjectsJson()
          .map(parsePlayerGameStatsRow);
        const teams = (await db.runAndReadAll(readFileSync('sql/stats/calculate-team-game-stats.sql', 'utf8')))
          .getRowObjectsJson()
          .map(parseTeamGameStatsRow);
        assert.deepEqual(
          players,
          expected.flatMap(s => s.players),
        );
        assert.deepEqual(
          teams,
          expected.flatMap(s => s.teams),
        );
        assert.deepEqual(JSON.parse(JSON.stringify(teams.map(teamGameStatsToRow))).map(parseTeamGameStatsRow), teams);
      }
    });
  },
);
