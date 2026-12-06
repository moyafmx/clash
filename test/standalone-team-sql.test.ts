import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGameState } from '../src/football-entities.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildClosingGameFixture,
  buildOvertimeFinishFixture,
  buildPlayTypeGameFixture,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { buildRunningPeriodExpiryFixture, buildTurnoverGapFixture } from './support/possession-stat-fixtures.ts';
import { withStoredGame } from './support/stored-game.ts';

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

dbTest('standalone Team examples expose expected scoring, advancement, two-point, Drive and Clock values', async () => {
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
      const query = readFileSync(`sql/stats/examples/${example.family}.sql`, 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      assert.equal(rows.length, 2);
      assert.partialDeepStrictEqual(
        rows.find(row => row.team_id === 'CLE'),
        example.expected,
      );
    });
  }
});
