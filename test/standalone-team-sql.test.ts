import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseEvent, parseGame, parseGameState, parsePlay } from '../src/model.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  playToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import {
  buildCancelledInterceptionFixture,
  buildClosingGameFixture,
  buildOvertimeFinishFixture,
  buildPlayTypeGameFixture,
  buildPuntPenaltyFixture,
  buildTurnoverSplitFixture,
} from './support/game-fixtures.ts';
import { insertRow, withStoredGame } from './support/game-stats-db.ts';
import { buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { buildRunningPeriodExpiryFixture, buildTurnoverGapFixture } from './support/possession-stat-fixtures.ts';

function thirdDownCompletionFixture() {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
  });
  fixture.states = fixture.states.map(state =>
    state.playId === 999 ? state : parseGameState({ ...state, down: 3, yardsToDown: 8 }),
  );
  return fixture;
}

test('standalone Team SQL preserves completed-Game contracts without helper views', async () => {
  for (const fixture of [
    buildClosingGameFixture(),
    buildClosingGameFixture({ conversion: 'twoPointConversion' }),
    buildPenaltyAttributionFixture({ unnamed: true }),
    buildPenaltyAttributionFixture({ defense: true }),
    buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'punt',
      initialYardsToGoal: 93,
      branch: ['snap', 'punt', 'puntBlocked', 'puntRecovered', 'tackleInbounds', 'safety'],
    }),
    buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'punt',
      branch: ['snap', 'punt', 'puntBlocked', 'puntLost', 'possessionChange', 'puntReturn', 'tackleInbounds'],
    }),
    buildCancelledInterceptionFixture(),
    thirdDownCompletionFixture(),
    buildTurnoverSplitFixture(),
    buildPuntPenaltyFixture({ linkedToPunt: true }),
    buildTurnoverGapFixture({ linkedToPunt: false }),
    buildRunningPeriodExpiryFixture(),
    buildOvertimeFinishFixture(),
  ]) {
    await withStoredGame(fixture, async db => {
      const expected = calculateGameStats(fixture);
      const query = readFileSync('database/calculate-team-game-stats.sql', 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.map(parseTeamGameStatsRow), expected.teams);
      for (const row of rows)
        assert.deepEqual(
          Object.keys(row)
            .filter(key => key.startsWith('unassigned_'))
            .sort(),
          ['unassigned_penalties', 'unassigned_penalty_yards', 'unassigned_safeties'],
        );
      assert.deepEqual((await db.runAndReadAll(query)).getRowObjectsJson(), rows);
      assert.deepEqual(JSON.parse(JSON.stringify(rows)).map(parseTeamGameStatsRow), expected.teams);
      for (const row of rows)
        await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(parseTeamGameStatsRow(row)) });
      const players = (
        await db.runAndReadAll(readFileSync('database/calculate-player-game-stats.sql', 'utf8'))
      ).getRowObjectsJson();
      assert.deepEqual(players.map(parsePlayerGameStatsRow), expected.players);
      for (const row of players)
        await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(parsePlayerGameStatsRow(row)) });
      await checkStoredDatabase(db);
      await db.run('DELETE FROM fact_game_states WHERE play_id = 999');
      assert.deepEqual((await db.runAndReadAll(query)).getRows(), []);
    });
  }
});

test('standalone Team examples expose expected scoring, advancement, two-point, Drive and Clock values', async () => {
  const examples = [
    {
      family: 'advancement',
      fixture: thirdDownCompletionFixture(),
      expected: {
        first_downs: 1,
        first_downs_pass: 1,
        third_down_attempts: 1,
        third_down_conversions: 1,
        fourth_down_attempts: 0,
      },
    },
    { family: 'scoring', fixture: buildClosingGameFixture(), expected: { points: 7, points_q4: 7, points_ot: 0 } },
    {
      family: 'advancement',
      fixture: buildClosingGameFixture({ conversion: 'twoPointConversion' }),
      expected: { first_downs: 1, first_downs_rush: 1, first_downs_pass: 0, two_point_attempts: 1, two_point_made: 1 },
    },
    {
      family: 'possession',
      fixture: buildClosingGameFixture(),
      expected: { drives: 1, drive_start_yards: 20, time_of_possession: 15 },
    },
    {
      family: 'possession',
      fixture: buildTurnoverGapFixture({ linkedToPunt: true }),
      expected: { time_of_possession: 35 },
    },
    { family: 'possession', fixture: buildRunningPeriodExpiryFixture(), expected: { time_of_possession: 55 } },
    { family: 'possession', fixture: buildOvertimeFinishFixture(), expected: { time_of_possession: 6 } },
  ];
  for (const example of examples) {
    await withStoredGame(example.fixture, async db => {
      const query = readFileSync(`database/examples/${example.family}.sql`, 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      assert.equal(rows.length, 2);
      assert.partialDeepStrictEqual(
        rows.find(row => row.team_id === 'CLE'),
        example.expected,
      );
      assert.deepEqual((await db.runAndReadAll(query)).getRowObjectsJson(), rows);
    });
  }
});

test('standalone Team SQL isolates Games sharing Player and Play identities without helper views', async () => {
  const first = buildClosingGameFixture();
  const original = buildTurnoverSplitFixture();
  const second = {
    ...original,
    game: parseGame({ ...original.game, gameId: 'gm0002', week: 2 }),
    plays: original.plays.map(play => parsePlay({ ...play, gameId: 'gm0002' })),
    events: original.events.map(event => parseEvent({ ...event, gameId: 'gm0002' })),
    states: original.states.map(state => parseGameState({ ...state, gameId: 'gm0002' })),
  };
  const expected = [...calculateGameStats(first).teams, ...calculateGameStats(second).teams];
  await withStoredGame(first, async db => {
    await insertRow(db, 'dim_games', { ...gameToRow(second.game) });
    for (const play of second.plays) await insertRow(db, 'fact_plays', { ...playToRow(play) });
    for (const event of second.events) await insertRow(db, 'fact_events', { ...eventToRow(event) });
    for (const state of second.states) await insertRow(db, 'fact_game_states', { ...gameStateToRow(state) });
    const query = readFileSync('database/calculate-team-game-stats.sql', 'utf8');
    const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
    assert.equal(rows.length, 4);
    assert.deepEqual(rows.map(parseTeamGameStatsRow), expected);
    assert.deepEqual((await db.runAndReadAll(query)).getRowObjectsJson(), rows);
  });
});
