import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateGameStats } from '../src/game-stats.ts';
import { parsePlay } from '../src/model.ts';
import { parseTeamGameStatsRow, teamGameStatsToRow } from '../src/rows.ts';
import {
  buildCancelledPuntFixture,
  buildPlayTypeGameFixture,
  buildPuntPenaltyFixture,
  buildTurnoverSplitFixture,
  buildTwoFieldGoalFixture,
} from './support/game-fixtures.ts';
import { checkStatsRoundTrip } from './support/game-stats-db.ts';
import { caseGame } from './support/play-cases.ts';

test('a made field goal uses recorded kick distance for its band and longest', () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'fieldGoal',
    branch: ['snap', 'fieldGoalKick', 'fieldGoalGood'],
  });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[0], {
    fgAttempts40To49: 1,
    fgMade40To49: 1,
    fgLong: 47,
    unassignedFgLong: null,
  });
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1003'),
    { fgAttempts40To49: 1, fgMade40To49: 1, fgLong: 47, gamesPlayed: 1 },
  );
});

test('field-goal distance bands use recorded makes and estimated misses consistently in both implementations', async () => {
  for (const example of [
    { distance: 19, spot: 2, attempts: 'fgAttempts0To19', made: 'fgMade0To19' },
    { distance: 20, spot: 3, attempts: 'fgAttempts20To29', made: 'fgMade20To29' },
    { distance: 29, spot: 12, attempts: 'fgAttempts20To29', made: 'fgMade20To29' },
    { distance: 30, spot: 13, attempts: 'fgAttempts30To39', made: 'fgMade30To39' },
    { distance: 39, spot: 22, attempts: 'fgAttempts30To39', made: 'fgMade30To39' },
    { distance: 40, spot: 23, attempts: 'fgAttempts40To49', made: 'fgMade40To49' },
    { distance: 49, spot: 32, attempts: 'fgAttempts40To49', made: 'fgMade40To49' },
    { distance: 50, spot: 33, attempts: 'fgAttempts50Plus', made: 'fgMade50Plus' },
  ]) {
    for (const outcome of ['fieldGoalGood', 'fieldGoalMissed']) {
      const fixture = buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'fieldGoal',
        branch: ['snap', 'fieldGoalKick', outcome],
        initialYardsToGoal: outcome === 'fieldGoalGood' ? 60 : example.spot,
      });
      if (outcome === 'fieldGoalGood')
        fixture.plays = fixture.plays.map(p => parsePlay({ ...p, yardGain: example.distance }));
      const stats = calculateGameStats(fixture);
      assert.partialDeepStrictEqual(stats.teams[0], {
        [example.attempts]: 1,
        [example.made]: outcome === 'fieldGoalGood' ? 1 : 0,
        fgLong: outcome === 'fieldGoalGood' ? example.distance : 0,
      });
      await checkStatsRoundTrip(fixture);
    }
  }
});

test('kickoffs, onside kicks, extra points, punts, and fair catches use their recorded roles', async () => {
  for (const example of [
    {
      playType: 'kickoff',
      branch: ['kickoff', 'touchback'],
      team: 1,
      expected: { kickoffs: 1, kickoffYards: 65, kickoffTouchbacks: 1 },
    },
    {
      playType: 'onsideKick',
      branch: ['onsideKick', 'onsideKickSuccessful', 'tackleInbounds'],
      team: 0,
      expected: { onsideKicks: 1, onsideKicksRecovered: 1 },
    },
    {
      playType: 'onsideKick',
      branch: ['onsideKick', 'onsideKickFailed', 'possessionChange', 'onsideKickReturn', 'tackleInbounds'],
      team: 0,
      expected: { onsideKicks: 1, onsideKicksRecovered: 0 },
    },
    {
      playType: 'extraPoint',
      branch: ['snap', 'extraPointKick', 'extraPointGood'],
      team: 0,
      expected: { xpAttempts: 1, xpMade: 1 },
    },
    {
      playType: 'extraPoint',
      branch: ['snap', 'extraPointKick', 'extraPointMissed'],
      team: 0,
      expected: { xpAttempts: 1, xpMade: 0 },
    },
    {
      playType: 'extraPoint',
      branch: ['snap', 'extraPointKick', 'extraPointBlocked'],
      team: 0,
      expected: { xpAttempts: 1, xpMade: 0 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
      team: 0,
      expected: { punts: 1, puntYards: 45, puntLong: 45 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'touchback'],
      team: 0,
      expected: { punts: 1, puntYards: 60, puntTouchbacks: 1, puntsInside20: 0 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'puntBlocked', 'puntRecovered', 'tackleInbounds'],
      team: 0,
      expected: { punts: 1, puntYards: -7, puntLong: -7, puntsBlocked: 1, puntsInside20: 0 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'fairCatch'],
      team: 1,
      expected: { fairCatches: 1, puntReturns: 0 },
    },
    { playType: 'kickoff', branch: ['kickoff', 'fairCatch'], team: 0, expected: { fairCatches: 1, kickReturns: 0 } },
    {
      playType: 'fieldGoal',
      branch: ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'fieldGoalRecovered', 'tackleInbounds'],
      team: 0,
      expected: { fgAttempts50Plus: 1, fgBlocked: 1, fgLong: 0 },
    },
  ] satisfies { playType: import('../src/model.ts').PlayType; branch: string[]; team: number; expected: object }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[example.team], example.expected);
    await checkStatsRoundTrip(fixture);
  }
});

test('inside-20 uses the final receiving-Team award and follows only linked enforcement', async () => {
  for (const example of [
    { spot: 79, count: 0 },
    { spot: 80, count: 0 },
    { spot: 81, count: 1 },
    { spot: 90, count: 1 },
  ]) {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
      finalYardsToGoal: example.spot,
    });
    assert.equal(calculateGameStats(fixture).teams[0].puntsInside20, example.count);
    await checkStatsRoundTrip(fixture);
  }
  for (const linkedToPunt of [true, false]) {
    const fixture = buildPuntPenaltyFixture({ linkedToPunt });
    assert.equal(calculateGameStats(fixture).teams[0].puntsInside20, linkedToPunt ? 1 : 0);
    await checkStatsRoundTrip(fixture);
  }
  const split = buildTurnoverSplitFixture({ firstType: 'punt' });
  assert.partialDeepStrictEqual(calculateGameStats(split).teams[0], { punts: 1, puntsInside20: 0 });
  await checkStatsRoundTrip(split);
});

test('longest made field goal is the maximum across the Game and unassigned kicking values survive rows', async () => {
  const fixture = buildTwoFieldGoalFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[0], {
    fgAttempts40To49: 1,
    fgAttempts30To39: 1,
    fgMade40To49: 1,
    fgMade30To39: 1,
    fgLong: 47,
  });
  await checkStatsRoundTrip(fixture);
  const row = { ...teamGameStatsToRow(stats.teams[0]), unassigned_fg_long: 47, unassigned_kickoff_yards: 65 };
  const restored = parseTeamGameStatsRow(JSON.parse(JSON.stringify(row)));
  assert.equal(restored.unassignedFgLong, 47);
  assert.equal(restored.unassignedPuntLong, null);
  assert.deepEqual(teamGameStatsToRow(restored), row);
  assert.throws(() => parseTeamGameStatsRow({ ...row, unassigned_xp_attempts: -1 }), /Invalid game metric/);
});

test('touchbacks and blocked punts remain excluded even when the awarded spot is inside the 20', async () => {
  for (const branch of [
    ['snap', 'punt', 'possessionChange', 'touchback'],
    ['snap', 'punt', 'puntBlocked', 'puntLost', 'possessionChange', 'puntReturn', 'tackleInbounds'],
    ['snap', 'punt', 'puntBlocked', 'puntRecovered', 'tackleInbounds'],
  ]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, playType: 'punt', branch, finalYardsToGoal: 90 });
    assert.equal(calculateGameStats(fixture).teams[0].puntsInside20, 0);
    await checkStatsRoundTrip(fixture);
  }
});

test('cancelled punt action contributes no kicking or return metrics', async () => {
  const fixture = buildCancelledPuntFixture();
  for (const team of calculateGameStats(fixture).teams)
    assert.partialDeepStrictEqual(team, { punts: 0, puntYards: 0, puntLong: 0, puntReturns: 0, puntsInside20: 0 });
  await checkStatsRoundTrip(fixture);
});
