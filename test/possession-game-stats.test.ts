import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateGameStats } from '../src/game-stats.ts';
import {
  buildClosingGameFixture,
  buildOvertimeFinishFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildPuntPenaltyFixture,
  buildTurnoverSplitFixture,
} from './support/game-fixtures.ts';
import { checkStatsRoundTrip } from './support/game-stats-db.ts';
import { caseGame } from './support/play-cases.ts';
import {
  buildRunningGapFixture,
  buildRunningPeriodExpiryFixture,
  buildTurnoverGapFixture,
} from './support/possession-stat-fixtures.ts';

test('Drives use their first field position and kick time belongs to receiving Teams', async () => {
  const fixture = buildClosingGameFixture();
  const stats = calculateGameStats(fixture);
  for (const team of stats.teams)
    assert.partialDeepStrictEqual(team, { drives: 1, driveStartYards: 20, timeOfPossession: 15 });
  await checkStatsRoundTrip(fixture);
});

test('possession includes running gaps and cancelled elapsed action, without copied continuation time', async () => {
  for (const [fixture, seconds] of [
    [buildRunningGapFixture(), 35],
    [buildRunningPeriodExpiryFixture(), 55],
    [buildPenaltyGameFixture(), 30],
    [buildTurnoverSplitFixture(), 8],
    [buildOvertimeFinishFixture(), 6],
  ] as const) {
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === 'CLE'),
      { timeOfPossession: seconds },
    );
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === 'NE'),
      { timeOfPossession: 0 },
    );
    await checkStatsRoundTrip(fixture);
  }
});

test('linked enforcement remains in the original possession action; a new foul starts its own', async () => {
  for (const linkedToPunt of [true, false]) {
    const fixture = buildPuntPenaltyFixture({ linkedToPunt });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === 'CLE'),
      { timeOfPossession: linkedToPunt ? 30 : 5 },
    );
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === 'NE'),
      { timeOfPossession: linkedToPunt ? 0 : 25 },
    );
    await checkStatsRoundTrip(fixture);
  }
});

test('successful onside kick time belongs to the receiving Team despite recovery by the kicker', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'onsideKick',
    branch: ['onsideKick', 'onsideKickSuccessful', 'tackleInbounds'],
  });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.teams.find(team => team.teamId === 'CLE'),
    { timeOfPossession: 0, drives: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.teams.find(team => team.teamId === 'NE'),
    { timeOfPossession: 30, drives: 0 },
  );
  await checkStatsRoundTrip(fixture);
});

test('the next awarded Team receives post-turnover gaps, while internal enforcement gaps stay with the action', async () => {
  for (const linkedToPunt of [false, true]) {
    const fixture = buildTurnoverGapFixture({ linkedToPunt });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === 'CLE'),
      { timeOfPossession: linkedToPunt ? 35 : 5 },
    );
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === 'NE'),
      { timeOfPossession: linkedToPunt ? 0 : 30 },
    );
    await checkStatsRoundTrip(fixture);
  }
});
