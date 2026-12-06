import assert from 'node:assert/strict';
import { parseEvent } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildCancelledInterceptionFixture,
  buildPlayTypeGameFixture,
  checkClosingGameFixture,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { checkStatsRoundTrip, checkStatsRoundTrips, type RoundTripCase } from './support/stored-game.ts';

dbTest('solo and assisted tackles credit the named defenders and reconcile Team totals', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const assisted of [false, true]) {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'rush',
      branch: assisted
        ? ['snap', 'handoff', 'run', 'tackleAssist', 'tackleInbounds']
        : ['snap', 'handoff', 'run', 'tackleInbounds'],
    });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1106'),
      { tacklesSolo: assisted ? 0 : 1, tacklesAssisted: assisted ? 1 : 0 },
    );
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1100'),
      { tacklesAssisted: assisted ? 1 : 0 },
    );
    assert.partialDeepStrictEqual(stats.teams[1], {
      tacklesSolo: assisted ? 0 : 1,
      tacklesAssisted: assisted ? 2 : 0,
    });
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('negative rushing and assisted sacks credit each defender without duplicating the sacker TFL', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const sack of [false, true]) {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: sack ? 'pass' : 'rush',
      branch: sack
        ? ['snap', 'dropback', 'sack', 'tackleAssist', 'tackleInbounds']
        : ['snap', 'handoff', 'run', 'tackleAssist', 'tackleInbounds'],
      caseOptions: sack ? {} : { eventYards: { 2: -3 } },
    });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1106'),
      { tacklesAssisted: 1, tacklesForLoss: 1, sacks: sack ? 1 : 0 },
    );
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1100'),
      { tacklesAssisted: 1, tacklesForLoss: 1, sacks: 0 },
    );
    assert.partialDeepStrictEqual(stats.teams[1], { tacklesAssisted: 2, tacklesForLoss: 2, sacks: sack ? 1 : 0 });
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('sack fumbles synthesize the sacker tackle while recovery movement cannot inherit its TFL', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'sack', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { namedRecoveryTackles: true, eventYards: { 4: 5 } },
  });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1106'),
    { tacklesSolo: 2, sacks: 1, tacklesForLoss: 1, forcedFumbles: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1001'),
    { fumbleRecoveries: 1 },
  );
  assert.partialDeepStrictEqual(stats.teams[1], {
    tacklesSolo: 2,
    tacklesForLoss: 1,
    forcedFumbles: 0,
  });
  await checkStatsRoundTrip(fixture);
});

dbTest('playerless recovery endings do not invent a tackle and recoveries belong to the recovering Team', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'rush',
    branch: ['snap', 'handoff', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
  });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[0], { fumbleRecoveries: 1 });
  assert.partialDeepStrictEqual(stats.teams[1], { tacklesSolo: 0, forcedFumbles: 0 });
  await checkStatsRoundTrip(fixture);
});

dbTest('assisted safety credits only the final tackler with the safety', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    initialYardsToGoal: 93,
    branch: ['snap', 'dropback', 'sack', 'tackleAssist', 'tackleInbounds', 'safety'],
  });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1106'),
    { safeties: 1, tacklesAssisted: 1 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1100'),
    { safeties: 0, tacklesAssisted: 1 },
  );
  assert.partialDeepStrictEqual(stats.teams[1], { safeties: 1 });
  await checkStatsRoundTrip(fixture);
});

dbTest('interceptions count separately from the existing interception return metrics', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'tackleInbounds'],
  });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1101'),
    { interceptions: 1, interceptionReturnYards: 20 },
  );
  assert.partialDeepStrictEqual(stats.teams[1], { interceptions: 1 });
  await checkStatsRoundTrip(fixture);
});

dbTest('named fumble forcer and opponent recovery receive independent defensive credits', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'rush',
    branch: ['snap', 'handoff', 'run', 'fumble', 'fumbleLost', 'possessionChange', 'fumbleReturn', 'tackleInbounds'],
  });
  fixture.events = fixture.events.map(event =>
    event.playId === 1 && event.eventName === 'fumble'
      ? parseEvent({ ...event, relatedPlayerId: 'pl1106', relatedPlayerTeamId: 'NE' })
      : event,
  );
  checkClosingGameFixture(fixture);
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1106'),
    { forcedFumbles: 1 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1101'),
    { fumbleRecoveries: 1 },
  );
  assert.partialDeepStrictEqual(stats.teams[1], { forcedFumbles: 1, fumbleRecoveries: 1 });
  await checkStatsRoundTrip(fixture);
});

dbTest('cancelled interceptions cannot create defensive credits', async () => {
  const fixture = buildCancelledInterceptionFixture();
  const stats = calculateGameStats(fixture);
  assert.equal(
    stats.teams.reduce((sum, team) => sum + team.interceptions, 0),
    0,
  );
  await checkStatsRoundTrip(fixture);
});

dbTest('conversion tackles and interceptions are excluded from defensive production', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const branch of [
    ['snap', 'dropback', 'interception', 'twoPointConversionFailed'],
    ['snap', 'dropback', 'sack', 'tackleInbounds', 'twoPointConversionFailed'],
  ]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, playType: 'twoPointConversion', branch });
    const stats = calculateGameStats(fixture);
    for (const team of stats.teams)
      assert.partialDeepStrictEqual(team, { interceptions: 0, tacklesSolo: 0, tacklesAssisted: 0, sacks: 0 });
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest(
  'a push out of bounds credits its named tackler like an inbounds tackle, and an unforced exit credits none',
  async () => {
    const roundTrips: RoundTripCase[] = [];
    for (const [branch, solo, assisted] of [
      [['snap', 'handoff', 'run', 'playerOutbounds(T)'], 1, 0],
      [['snap', 'handoff', 'run', 'tackleAssist', 'playerOutbounds(T)'], 0, 2],
      [['snap', 'handoff', 'run', 'playerOutbounds'], 0, 0],
    ] as const) {
      const fixture = buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'rush',
        branch: [...branch],
        caseOptions: { eventYards: { 2: -2 } },
      });
      const stats = calculateGameStats(fixture);
      assert.partialDeepStrictEqual(stats.teams[1], {
        tacklesSolo: solo,
        tacklesAssisted: assisted,
        tacklesForLoss: solo + assisted,
      });
      roundTrips.push(fixture);
    }
    await checkStatsRoundTrips(roundTrips);
  },
);
