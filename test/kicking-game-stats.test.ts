import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePlay } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseTeamGameStatsRow, teamGameStatsToRow } from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildCancelledPuntFixture,
  buildPlayTypeGameFixture,
  buildPuntPenaltyFixture,
  buildTurnoverSplitFixture,
  buildTwoFieldGoalFixture,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { checkStatsRoundTrips, type RoundTripCase } from './support/stored-game.ts';

for (const [playType, kick, block, metric] of [
  ['punt', 'punt', 'puntBlocked', 'puntsBlocked'],
  ['fieldGoal', 'fieldGoalKick', 'fieldGoalBlocked', 'fgBlocked'],
  ['extraPoint', 'extraPointKick', 'extraPointBlocked', 'xpBlocked'],
] as const) {
  test(`${metric} credits only the blocker and defending Team`, () => {
    const branch = ['snap', kick, block];
    if (playType !== 'extraPoint') branch.push('possessionChange');
    const fixture = buildPlayTypeGameFixture({ game: caseGame, playType, branch });
    const event = fixture.events.find(e => e.eventName === block);
    assert.ok(event);
    const stats = calculateGameStats(fixture);
    assert.deepEqual(
      stats.teams.map(team => team[metric]),
      [0, 1],
    );
    assert.equal(stats.players.find(player => player.playerId === event.relatedPlayerId)?.[metric], 1);
    assert.equal(stats.players.find(player => player.playerId === event.mainPlayerId)?.[metric], 0);
  });
}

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
  });
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1003'),
    { fgAttempts40To49: 1, fgMade40To49: 1, fgLong: 47 },
  );
});

dbTest('field-goal distance bands use recorded makes and kick spots consistently in both implementations', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const example of [
    { distance: 20, spot: 2, hold: -8, attempts: 'fgAttempts20To29', made: 'fgMade20To29' },
    { distance: 19, spot: 2, attempts: 'fgAttempts0To19', made: 'fgMade0To19' },
    { distance: 20, spot: 3, attempts: 'fgAttempts20To29', made: 'fgMade20To29' },
    { distance: 29, spot: 12, attempts: 'fgAttempts20To29', made: 'fgMade20To29' },
    { distance: 30, spot: 13, attempts: 'fgAttempts30To39', made: 'fgMade30To39' },
    { distance: 39, spot: 22, attempts: 'fgAttempts30To39', made: 'fgMade30To39' },
    { distance: 40, spot: 23, attempts: 'fgAttempts40To49', made: 'fgMade40To49' },
    { distance: 49, spot: 32, attempts: 'fgAttempts40To49', made: 'fgMade40To49' },
    { distance: 50, spot: 33, attempts: 'fgAttempts50To59', made: 'fgMade50To59' },
    { distance: 59, spot: 42, attempts: 'fgAttempts50To59', made: 'fgMade50To59' },
    { distance: 60, spot: 43, attempts: 'fgAttempts60Plus', made: 'fgMade60Plus' },
  ]) {
    for (const outcome of ['fieldGoalGood', 'fieldGoalMissed']) {
      const fixture = buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'fieldGoal',
        branch: ['snap', 'fieldGoalKick', outcome],
        caseOptions: example.hold ? { eventYards: { 1: example.hold } } : {},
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
      roundTrips.push(fixture);
    }
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('kickoffs, onside kicks, extra points, punts, and fair catches use their recorded roles', async () => {
  const roundTrips: RoundTripCase[] = [];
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
      branch: ['snap', 'punt', 'puntBlocked', 'possessionChange'],
      team: 0,
      expected: { punts: 1, puntYards: -15, puntLong: -15, puntsBlocked: 0, puntsInside20: 0 },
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
      branch: ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'],
      team: 0,
      expected: { fgAttempts60Plus: 1, fgBlocked: 0, fgLong: 0 },
    },
  ] satisfies {
    playType: import('../src/football-entities.ts').PlayType;
    branch: string[];
    team: number;
    expected: object;
  }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[example.team], example.expected);
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('inside-20 uses the final receiving-Team award and follows only linked enforcement', async () => {
  const roundTrips: RoundTripCase[] = [];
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
    roundTrips.push(fixture);
  }
  for (const linkedToPunt of [true, false]) {
    const fixture = buildPuntPenaltyFixture({ linkedToPunt });
    assert.equal(calculateGameStats(fixture).teams[0].puntsInside20, linkedToPunt ? 1 : 0);
    roundTrips.push(fixture);
  }
  const split = buildTurnoverSplitFixture({ firstType: 'punt' });
  assert.partialDeepStrictEqual(calculateGameStats(split).teams[0], { punts: 1, puntsInside20: 0 });
  roundTrips.push(split);
  await checkStatsRoundTrips(roundTrips);
});

dbTest('longest made field goal is the maximum across the Game and survives rows', async () => {
  const fixture = buildTwoFieldGoalFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[0], {
    fgAttempts40To49: 1,
    fgAttempts30To39: 1,
    fgMade40To49: 1,
    fgMade30To39: 1,
    fgLong: 47,
  });
  await checkStatsRoundTrips([fixture]);
  const row = teamGameStatsToRow(stats.teams[0]);
  const restored = parseTeamGameStatsRow(JSON.parse(JSON.stringify(row)));
  assert.equal(restored.fgLong, 47);
  assert.equal(restored.puntLong, 0);
  assert.deepEqual(teamGameStatsToRow(restored), row);
  assert.throws(() => parseTeamGameStatsRow({ ...row, xp_attempts: -1 }), /Invalid game metric/);
});

dbTest('touchbacks and blocked punts remain excluded even when the awarded spot is inside the 20', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const branch of [
    ['snap', 'punt', 'possessionChange', 'touchback'],
    ['snap', 'punt', 'puntBlocked', 'possessionChange'],
  ]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, playType: 'punt', branch, finalYardsToGoal: 90 });
    assert.equal(calculateGameStats(fixture).teams[0].puntsInside20, 0);
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('cancelled punt action contributes no kicking or return metrics', async () => {
  const fixture = buildCancelledPuntFixture();
  for (const team of calculateGameStats(fixture).teams)
    assert.partialDeepStrictEqual(team, { punts: 0, puntYards: 0, puntLong: 0, puntReturns: 0, puntsInside20: 0 });
  await checkStatsRoundTrips([fixture]);
});

test('a cancelled block earns no defensive credit', () => {
  const fixture = buildCancelledPuntFixture('block');
  assert.ok(fixture.events.some(e => e.eventName === 'puntBlocked' && !e.isRecorded));
  const { teams, players } = calculateGameStats(fixture);
  for (const row of [...teams, ...players]) assert.equal(row.puntsBlocked, 0);
});
