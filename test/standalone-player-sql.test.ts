import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dbTest } from './support/db-test.ts';
import { buildPlayTypeGameFixture, buildPuntPenaltyFixture } from './support/game-fixtures.ts';
import { buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { withStoredGame } from './support/stored-game.ts';

dbTest('family SQL examples expose independently expected contributions with no helper views', async () => {
  const examples = [
    ...(
      [
        ['punt', ['snap', 'punt', 'puntBlocked', 'possessionChange'], 'punts_blocked'],
        ['fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'], 'fg_blocked'],
        ['extraPoint', ['snap', 'extraPointKick', 'extraPointBlocked'], 'xp_blocked'],
      ] as const
    ).map(([playType, branch, metric]) => ({
      family: 'kicking',
      fixture: buildPlayTypeGameFixture({ game: caseGame, playType, branch: [...branch] }),
      player: 'pl1106',
      metric,
      expected: 1,
    })),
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
      const query = readFileSync(`sql/stats/examples/${example.family}.sql`, 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      const values = rows
        .filter(row => row.player_id === example.player && row.metric === example.metric)
        .map(row => row.value);
      assert.ok(
        values.every(value => typeof value === 'number'),
        JSON.stringify([example.family, values]),
      );
      assert.equal(
        values.reduce((sum, value) => sum + Number(value), 0),
        example.expected,
        example.family,
      );
    });
  }
});
