import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseEvent } from '../src/model.ts';
import { parseTeamGameStatsRow, teamGameStatsToRow } from '../src/rows.ts';
import {
  buildCancelledInterceptionFixture,
  buildPlayTypeGameFixture,
  buildTurnoverSplitFixture,
} from './support/game-fixtures.ts';
import { checkStatsRoundTrip } from './support/game-stats-db.ts';
import { caseGame } from './support/play-cases.ts';

test('a recorded kickoff return credits its Player and Team without offensive yardage', () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'kickoff',
    branch: ['kickoff', 'kickoffReturn', 'tackleInbounds'],
  });
  const stats = calculateGameStats(fixture);
  const player = stats.players.find(p => p.playerId === 'pl1001');
  assert.ok(player);
  assert.equal(player.kickReturns, 1);
  assert.equal(player.kickReturnYards, 20);
  assert.equal(player.kickReturnLong, 20);
  assert.equal(player.gamesPlayed, 1);
  assert.partialDeepStrictEqual(stats.teams[0], {
    kickReturns: 1,
    kickReturnYards: 20,
    kickReturnLong: 20,
    unassignedKickReturnYards: 0,
    unassignedKickReturnLong: null,
    totalYards: 0,
  });
});

test('all five return families preserve counts, yardage, longest, and SQL parity', async () => {
  for (const example of [
    {
      playType: 'kickoff',
      branch: ['kickoff', 'kickoffReturn', 'tackleInbounds'],
      team: 0,
      expected: { kickReturns: 1, kickReturnYards: 20, kickReturnLong: 20 },
    },
    {
      playType: 'onsideKick',
      branch: ['onsideKick', 'onsideKickFailed', 'possessionChange', 'onsideKickReturn', 'tackleInbounds'],
      team: 1,
      expected: { kickReturns: 1, kickReturnYards: 20, kickReturnLong: 20 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
      team: 1,
      expected: { puntReturns: 1, puntReturnYards: 20, puntReturnLong: 20 },
    },
    {
      playType: 'interception',
      branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'tackleInbounds'],
      team: 1,
      expected: { interceptionReturnYards: 20, interceptionReturnLong: 20 },
    },
    {
      playType: 'fumble',
      branch: [
        'snap',
        'handoff',
        'run',
        'fumble',
        'fumbleLost(B)',
        'possessionChange',
        'fumbleReturn',
        'tackleInbounds',
      ],
      team: 1,
      expected: { fumbleReturns: 1, fumbleReturnYards: 20, fumbleReturnLong: 20 },
    },
    {
      playType: 'fieldGoal',
      branch: ['snap', 'fieldGoalKick', 'fieldGoalMissed', 'possessionChange', 'fieldGoalReturn', 'tackleInbounds'],
      team: 1,
      expected: { fieldGoalReturns: 1, fieldGoalReturnYards: 20, fieldGoalReturnLong: 20 },
    },
    {
      playType: 'fieldGoal',
      branch: [
        'snap',
        'fieldGoalKick',
        'fieldGoalBlocked',
        'fieldGoalLost',
        'possessionChange',
        'fieldGoalReturn',
        'tackleInbounds',
      ],
      team: 1,
      expected: { fieldGoalReturns: 1, fieldGoalReturnYards: 20, fieldGoalReturnLong: 20 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'puntBlocked', 'puntLost', 'possessionChange', 'puntReturn', 'tackleInbounds'],
      team: 1,
      expected: { puntReturns: 1, puntReturnYards: 20, puntReturnLong: 20 },
    },
  ] satisfies { playType: import('../src/model.ts').PlayType; branch: string[]; team: number; expected: object }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(stats.teams[example.team], { ...example.expected, totalYards: 0 });
    const carrier = stats.players.find(p => p.playerId === (example.team === 0 ? 'pl1001' : 'pl1101'));
    assert.partialDeepStrictEqual(carrier, example.expected);
    await checkStatsRoundTrip(fixture);
  }
});

test('own recoveries retain each return family without adding another return', async () => {
  for (const example of [
    {
      playType: 'kickoff',
      branch: ['kickoff', 'kickoffReturn', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
      recovery: 3,
      team: 0,
      expected: { kickReturns: 1, kickReturnYards: 25, kickReturnLong: 25 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
      recovery: 5,
      team: 1,
      expected: { puntReturns: 1, puntReturnYards: 25, puntReturnLong: 25 },
    },
    {
      playType: 'interception',
      branch: [
        'snap',
        'dropback',
        'interception',
        'possessionChange',
        'interceptionReturn',
        'fumble',
        'fumbleRecovered',
        'tackleOutbounds',
      ],
      recovery: 6,
      team: 1,
      expected: { interceptionReturnYards: 25, interceptionReturnLong: 25 },
    },
    {
      playType: 'fumble',
      branch: [
        'snap',
        'handoff',
        'run',
        'fumble',
        'fumbleLost(B)',
        'possessionChange',
        'fumbleReturn',
        'fumble',
        'fumbleRecovered',
        'tackleInbounds',
      ],
      recovery: 8,
      team: 1,
      expected: { fumbleReturns: 1, fumbleReturnYards: 25, fumbleReturnLong: 25 },
    },
    {
      playType: 'fieldGoal',
      branch: [
        'snap',
        'fieldGoalKick',
        'fieldGoalMissed',
        'possessionChange',
        'fieldGoalReturn',
        'fumble',
        'fumbleRecovered',
        'tackleOutbounds',
      ],
      recovery: 6,
      team: 1,
      expected: { fieldGoalReturns: 1, fieldGoalReturnYards: 25, fieldGoalReturnLong: 25 },
    },
    {
      playType: 'punt',
      branch: [
        'snap',
        'punt',
        'puntBlocked',
        'puntLost',
        'possessionChange',
        'puntReturn',
        'fumble',
        'fumbleRecovered',
        'tackleOutbounds',
      ],
      recovery: 7,
      team: 1,
      expected: { puntReturns: 1, puntReturnYards: 25, puntReturnLong: 25 },
    },
    {
      playType: 'fieldGoal',
      branch: [
        'snap',
        'fieldGoalKick',
        'fieldGoalBlocked',
        'fieldGoalLost',
        'possessionChange',
        'fieldGoalReturn',
        'fumble',
        'fumbleRecovered',
        'tackleOutbounds',
      ],
      recovery: 7,
      team: 1,
      expected: { fieldGoalReturns: 1, fieldGoalReturnYards: 25, fieldGoalReturnLong: 25 },
    },
  ] satisfies {
    playType: import('../src/model.ts').PlayType;
    branch: string[];
    recovery: number;
    team: number;
    expected: object;
  }[]) {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: example.playType,
      branch: example.branch,
      initialYardsToGoal: example.playType === 'kickoff' ? 35 : 60,
      caseOptions: { eventYards: { [example.recovery]: 5 }, namedRecoveryTackles: true },
    });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(stats.teams[example.team], { ...example.expected, rushYards: 0, totalYards: 0 });
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === (example.team === 0 ? 'pl1001' : 'pl1101')),
      example.expected,
    );
    await checkStatsRoundTrip(fixture);
  }
});

test('teammate recovery touchdowns keep the return family and credit only the scorer', async () => {
  const fixture = buildPlayTypeGameFixture({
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
      'touchdown',
    ],
    caseOptions: { eventYards: { 6: 35 } },
  });
  fixture.events = fixture.events.map(e =>
    e.eventName === 'fumbleRecovered'
      ? parseEvent({ ...e, relatedPlayerId: 'pl1102' })
      : e.eventName === 'touchdown'
        ? parseEvent({ ...e, mainPlayerId: 'pl1102' })
        : e,
  );
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1101'),
    { interceptionReturnYards: 20, interceptionReturnLong: 20, interceptionReturnTouchdowns: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1102'),
    {
      interceptionReturnYards: 35,
      interceptionReturnLong: 35,
      interceptionReturnTouchdowns: 1,
      receivingTouchdowns: 0,
      rushTouchdowns: 0,
    },
  );
  assert.partialDeepStrictEqual(stats.teams[1], {
    interceptionReturnYards: 55,
    interceptionReturnLong: 35,
    interceptionReturnTouchdowns: 1,
    rushTouchdowns: 0,
    passTouchdowns: 0,
    totalYards: 0,
  });
  await checkStatsRoundTrip(fixture);
});

test('a return turnover starts a new fumble-return family across continuation Plays', async () => {
  const fixture = buildTurnoverSplitFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[1], {
    interceptionReturnYards: 20,
    interceptionReturnLong: 20,
    fumbleReturns: 0,
    fumbleReturnYards: 0,
    fumblesLost: 1,
    totalYards: 0,
  });
  assert.partialDeepStrictEqual(stats.teams[0], {
    interceptionReturnYards: 0,
    fumbleReturns: 1,
    fumbleReturnYards: 7,
    fumbleReturnLong: 7,
    totalYards: 0,
  });
  await checkStatsRoundTrip(fixture);
  assert.deepEqual(
    calculateGameStats({
      ...fixture,
      plays: [...fixture.plays].reverse(),
      events: [...fixture.events].reverse(),
      players: [...fixture.players].reverse(),
    }),
    stats,
  );
});

test('zero and negative returns retain their attempts and signed longest values', async () => {
  for (const yards of [0, -3]) {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
      caseOptions: { eventYards: { 3: yards } },
    });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(stats.teams[1], {
      puntReturns: 1,
      puntReturnYards: yards,
      puntReturnLong: yards,
      unassignedPuntReturnLong: null,
    });
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1101'),
      { puntReturns: 1, puntReturnYards: yards, puntReturnLong: yards, gamesPlayed: 1 },
    );
    await checkStatsRoundTrip(fixture);
  }
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'punt',
    branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'fumble', 'fumbleRecovered', 'tackleOutbounds'],
    caseOptions: { eventYards: { 5: -23 }, namedRecoveryTackles: true },
  });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[1], {
    puntReturns: 1,
    puntReturnYards: -3,
    puntReturnLong: -3,
  });
  await checkStatsRoundTrip(fixture);
});

test('recoveries without return action, fair catches, and cancelled returns add no return count', async () => {
  for (const example of [
    { playType: 'onsideKick', branch: ['onsideKick', 'onsideKickSuccessful', 'tackleInbounds'] },
    { playType: 'kickoff', branch: ['kickoff', 'touchback'] },
    { playType: 'punt', branch: ['snap', 'punt', 'possessionChange', 'fairCatch'] },
    {
      playType: 'fumble',
      branch: ['snap', 'handoff', 'run', 'fumble', 'fumbleLost(B)', 'possessionChange', 'touchback'],
    },
  ] satisfies { playType: import('../src/model.ts').PlayType; branch: string[] }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    const stats = calculateGameStats(fixture);
    for (const t of stats.teams)
      assert.partialDeepStrictEqual(t, { kickReturns: 0, puntReturns: 0, fumbleReturns: 0, fieldGoalReturns: 0 });
    await checkStatsRoundTrip(fixture);
  }
  const cancelled = buildCancelledInterceptionFixture();
  for (const t of calculateGameStats(cancelled).teams)
    assert.partialDeepStrictEqual(t, {
      interceptionReturnYards: 0,
      interceptionReturnLong: 0,
      interceptionReturnTouchdowns: 0,
    });
  await checkStatsRoundTrip(cancelled);
});

test('return touchdowns never earn offensive touchdown credit', async () => {
  for (const example of [
    {
      playType: 'kickoff',
      branch: ['kickoff', 'kickoffReturn', 'touchdown'],
      team: 0,
      expected: { kickReturns: 1, kickReturnTouchdowns: 1 },
    },
    {
      playType: 'onsideKick',
      branch: ['onsideKick', 'onsideKickFailed', 'possessionChange', 'onsideKickReturn', 'touchdown'],
      team: 1,
      expected: { kickReturns: 1, kickReturnTouchdowns: 1 },
    },
    {
      playType: 'punt',
      branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'touchdown'],
      team: 1,
      expected: { puntReturns: 1, puntReturnTouchdowns: 1 },
    },
    {
      playType: 'interception',
      branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'touchdown'],
      team: 1,
      expected: { interceptionReturnTouchdowns: 1 },
    },
    {
      playType: 'fumble',
      branch: ['snap', 'handoff', 'run', 'fumble', 'fumbleLost(B)', 'possessionChange', 'fumbleReturn', 'touchdown'],
      team: 1,
      expected: { fumbleReturns: 1, fumbleReturnTouchdowns: 1 },
    },
    {
      playType: 'fieldGoal',
      branch: ['snap', 'fieldGoalKick', 'fieldGoalMissed', 'possessionChange', 'fieldGoalReturn', 'touchdown'],
      team: 1,
      expected: { fieldGoalReturns: 1, fieldGoalReturnTouchdowns: 1 },
    },
  ] satisfies { playType: import('../src/model.ts').PlayType; branch: string[]; team: number; expected: object }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[example.team], {
      ...example.expected,
      passTouchdowns: 0,
      rushTouchdowns: 0,
      totalYards: 0,
    });
    await checkStatsRoundTrip(fixture);
  }
});

test('return row properties preserve explicit signed unassigned values and nullable longest', () => {
  const fixture = buildTurnoverSplitFixture();
  const team = calculateGameStats(fixture).teams[0];
  const row = { ...teamGameStatsToRow(team), unassigned_fumble_return_yards: -3, unassigned_fumble_return_long: -3 };
  const restored = parseTeamGameStatsRow(JSON.parse(JSON.stringify(row)));
  assert.equal(restored.unassignedFumbleReturnYards, -3);
  assert.equal(restored.unassignedFumbleReturnLong, -3);
  assert.equal(restored.unassignedPuntReturnLong, null);
  assert.deepEqual(teamGameStatsToRow(restored), row);
  assert.throws(() => parseTeamGameStatsRow({ ...row, unassigned_kick_returns: -1 }), /Invalid game metric/);
  assert.throws(() => parseTeamGameStatsRow({ ...row, unassigned_punt_return_long: 0.5 }), /Invalid game metric/);
});
