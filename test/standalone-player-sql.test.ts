import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { parsePlayerGameStatsRow, playerGameStatsToRow, teamGameStatsToRow } from '../src/rows.ts';
import {
  buildClosingGameFixture,
  buildPlayTypeGameFixture,
  buildPuntPenaltyFixture,
  buildTurnoverSplitFixture,
} from './support/game-fixtures.ts';
import { insertRow, withStoredGame } from './support/game-stats-db.ts';
import { buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';
import { caseGame } from './support/play-cases.ts';

test('standalone Player SQL calculates and stores completed-Game results without helper views', async () => {
  for (const fixture of [
    buildClosingGameFixture(),
    buildClosingGameFixture({ conversion: 'twoPointConversion' }),
    buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'pass',
      branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
      caseOptions: { namedRecoveryTackles: true, eventYards: { 2: -3, 4: 2 } },
    }),
    buildTurnoverSplitFixture(),
    buildPenaltyAttributionFixture({ unnamed: true }),
  ]) {
    await withStoredGame(fixture, async db => {
      const expected = calculateGameStats(fixture);
      const query = readFileSync('database/calculate-player-game-stats.sql', 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      assert.deepEqual(rows.map(parsePlayerGameStatsRow), expected.players);
      assert.deepEqual((await db.runAndReadAll(query)).getRowObjectsJson(), rows);
      for (const row of rows)
        await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(parsePlayerGameStatsRow(row)) });
      for (const team of expected.teams) await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(team) });
      assert.deepEqual(JSON.parse(JSON.stringify(rows)).map(parsePlayerGameStatsRow), expected.players);
      await checkStoredDatabase(db);
      await db.run('DELETE FROM fact_game_states WHERE play_id = 999');
      assert.deepEqual((await db.runAndReadAll(query)).getRows(), []);
    });
  }
});

test('family SQL examples expose independently expected contributions with no helper views', async () => {
  const examples = [
    {
      family: 'offense',
      fixture: buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'pass',
        branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
        caseOptions: { namedRecoveryTackles: true, eventYards: { 2: 8, 4: 5 } },
      }),
      player: 'pl1000',
      metric: 'pass_yards',
      expected: 13,
    },
    {
      family: 'returns',
      fixture: buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'interception',
        branch: [
          'snap',
          'dropback',
          'interception',
          'possessionChange',
          'interceptionReturn',
          'fumble',
          'fumbleRecovered',
          'tackleInbounds',
        ],
        caseOptions: { namedRecoveryTackles: true, eventYards: { 6: 5 } },
      }),
      player: 'pl1101',
      metric: 'interception_return_yards',
      expected: 25,
    },
    {
      family: 'kicking',
      fixture: buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'fieldGoal',
        branch: ['snap', 'fieldGoalKick', 'fieldGoalGood'],
      }),
      player: 'pl1003',
      metric: 'fg_long',
      expected: 47,
    },
    {
      family: 'penalties',
      fixture: buildPenaltyAttributionFixture({ defense: true }),
      player: 'pl1106',
      metric: 'penalty_yards',
      expected: 10,
    },
    {
      family: 'penalties',
      fixture: buildPuntPenaltyFixture({ linkedToPunt: true }),
      player: 'pl1102',
      metric: 'penalty_yards',
      expected: 5,
    },
    {
      family: 'defense',
      fixture: buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'pass',
        branch: ['snap', 'dropback', 'sack', 'tackleInbounds'],
      }),
      player: 'pl1106',
      metric: 'sacks',
      expected: 1,
    },
  ];
  for (const example of examples) {
    await withStoredGame(example.fixture, async db => {
      const query = readFileSync(`database/examples/${example.family}.sql`, 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      const values = rows
        .filter(row => row.player_id === example.player && row.metric === example.metric)
        .map(row => row.value);
      assert.ok(values.every(value => typeof value === 'number'));
      assert.equal(
        values.reduce((sum, value) => sum + Number(value), 0),
        example.expected,
        example.family,
      );
      assert.deepEqual((await db.runAndReadAll(query)).getRowObjectsJson(), rows);
    });
  }
});
