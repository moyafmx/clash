import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { parseEvent, parsePlay, parsePlayerGameStats, parseTeamGameStats } from '../src/football-entities.ts';
import { calculateGameStats, TYPESCRIPT_CALCULATORS } from '../src/game-stats.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildCancelledInterceptionFixture,
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildTurnoverSplitFixture,
  buildTwoRushFixture,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { checkStatsRoundTrips, insertUncheckedRow, type RoundTripCase, withStoredGame } from './support/stored-game.ts';

test('completed passing action credits the passer and receiver and reconciles Team offense', () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
  });
  const stats = calculateGameStats(fixture);
  const passer = stats.players.find(p => p.playerId === 'pl1000');
  const receiver = stats.players.find(p => p.playerId === 'pl1001');
  assert.ok(passer && receiver);
  assert.equal(passer.passAttempts, 1);
  assert.equal(passer.passCompletions, 1);
  assert.equal(passer.passYards, 8);
  assert.equal(passer.passLong, 8);
  assert.equal(receiver.targets, 1);
  assert.equal(receiver.receptions, 1);
  assert.equal(receiver.receivingYards, 8);
  assert.equal(receiver.receivingLong, 8);
  assert.equal(stats.teams[0].passYards, 8);
  assert.equal(stats.teams[0].netPassYards, 8);
  assert.equal(stats.teams[0].totalYards, 8);
});

dbTest('SQL independently calculates offensive passing rows', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
  });
  await withStoredGame(fixture, async db => {
    const expected = calculateGameStats(fixture);
    const players = (
      await db.runAndReadAll(readFileSync('sql/stats/calculate-player-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    const teams = (
      await db.runAndReadAll(readFileSync('sql/stats/calculate-team-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    assert.deepEqual(players.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(teams.map(parseTeamGameStatsRow), expected.teams);
  });
});

dbTest(
  'ordinary rushes, kneels, incompletions, sacks, and interceptions retain their distinct statistics',
  async () => {
    const roundTrips: RoundTripCase[] = [];
    for (const example of [
      {
        playType: 'rush',
        branch: ['snap', 'handoff', 'run', 'tackleInbounds'],
        player: 'pl1001',
        expected: { rushAttempts: 1, rushYards: 8, rushLong: 8 },
      },
      {
        playType: 'rush',
        branch: ['snap', 'kneel'],
        player: 'pl1000',
        expected: { rushAttempts: 1, rushYards: -1, rushLong: -1 },
        team: { rushLong: -1, totalYards: -1 },
      },
      {
        playType: 'pass',
        branch: ['snap', 'dropback', 'passIncomplete'],
        player: 'pl1000',
        expected: { passAttempts: 1, passCompletions: 0, passYards: 0, passLong: 0 },
      },
      {
        playType: 'pass',
        branch: ['snap', 'dropback', 'sack', 'tackleInbounds'],
        player: 'pl1000',
        expected: { passAttempts: 0, sacked: 1, sackedYards: 7, rushAttempts: 0 },
        team: { netPassYards: -7, totalYards: -7 },
      },
      {
        playType: 'interception',
        branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'tackleInbounds'],
        player: 'pl1000',
        expected: { passAttempts: 1, interceptionsThrown: 1, passYards: 0 },
        team: { turnovers: 1, totalYards: 0 },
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
        player: 'pl1001',
        expected: { rushAttempts: 1, rushYards: 8, fumbles: 1, fumblesLost: 1 },
        team: { totalYards: 8, turnovers: 1 },
      },
    ] satisfies {
      playType: import('../src/football-entities.ts').PlayType;
      branch: string[];
      player: string;
      expected: object;
      team?: object;
    }[]) {
      const fixture = buildPlayTypeGameFixture({ game: caseGame, playType: example.playType, branch: example.branch });
      const stats = calculateGameStats(fixture);
      assert.partialDeepStrictEqual(
        stats.players.find(p => p.playerId === example.player),
        example.expected,
      );
      if (example.team) assert.partialDeepStrictEqual(stats.teams[0], example.team);
      roundTrips.push(fixture);
    }
    await checkStatsRoundTrips(roundTrips);
  },
);

dbTest(
  'own recoveries continue offensive yards and touchdown families without extra attempts or receptions',
  async () => {
    const roundTrips: RoundTripCase[] = [];
    const examples: {
      playType: import('../src/football-entities.ts').PlayType;
      branch: string[];
      caseOptions: { eventYards: Record<number, number> };
      expected: object;
      carrier: object;
      team?: object;
    }[] = [
      {
        playType: 'pass',
        branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
        caseOptions: { eventYards: { 4: 5 } },
        expected: { passYards: 13, passLong: 13 },
        carrier: { receivingYards: 13, receivingLong: 13, receptions: 1, fumbles: 1 },
      },
      {
        playType: 'rush',
        branch: ['snap', 'handoff', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
        caseOptions: { eventYards: { 4: 5 } },
        expected: { passYards: 0 },
        carrier: { rushYards: 13, rushLong: 13, rushAttempts: 1, fumbles: 1 },
      },
      {
        playType: 'pass',
        branch: ['snap', 'dropback', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
        caseOptions: { eventYards: { 2: -8, 3: 9 } },
        expected: { rushAttempts: 0, rushYards: 0, rushLong: 0, sacked: 1, sackedYards: 0, fumbles: 1 },
        carrier: { offensiveFumbleReturnYards: 1, rushLong: 0, rushAttempts: 0 },
        team: { totalYards: 0, rushLong: 0 },
      },
      {
        playType: 'pass',
        branch: ['snap', 'dropback', 'sack', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
        caseOptions: { eventYards: { 4: 9 } },
        expected: { sacked: 1, sackedYards: 0, fumbles: 1, rushAttempts: 0 },
        carrier: { offensiveFumbleReturnYards: 2, rushAttempts: 0 },
        team: { netPassYards: 0, totalYards: 0 },
      },
    ];
    for (const example of examples) {
      const fixture = buildPlayTypeGameFixture({
        game: caseGame,
        ...example,
        caseOptions: { ...example.caseOptions, namedRecoveryTackles: true },
      });
      const stats = calculateGameStats(fixture);
      assert.partialDeepStrictEqual(
        stats.players.find(p => p.playerId === 'pl1000'),
        example.expected,
      );
      assert.partialDeepStrictEqual(
        stats.players.find(p => p.playerId === 'pl1001'),
        example.carrier,
      );
      if (example.team) assert.partialDeepStrictEqual(stats.teams[0], example.team);
      roundTrips.push(fixture);
    }
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'pass',
      branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'touchdown'],
      caseOptions: { eventYards: { 4: 52 } },
    });
    fixture.events = fixture.events.map(e =>
      e.eventName === 'fumbleRecovered'
        ? parseEvent({ ...e, relatedPlayerId: 'pl1002' })
        : e.eventName === 'touchdown'
          ? parseEvent({ ...e, mainPlayerId: 'pl1002' })
          : e,
    );
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1000'),
      { passYards: 8, passLong: 8, passTouchdowns: 0 },
    );
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1001'),
      { receivingYards: 8, receivingLong: 8, receptions: 1, receivingTouchdowns: 0 },
    );
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1002'),
      { offensiveFumbleReturnYards: 52, offensiveFumbleReturnTouchdowns: 1, receivingTouchdowns: 0, rushYards: 0 },
    );
    roundTrips.push(fixture);
    await checkStatsRoundTrips(roundTrips);
  },
);

dbTest('cancellation, conversions, and opponent returns do not inflate offensive production', async () => {
  const roundTrips: RoundTripCase[] = [];
  const cancelled = buildPenaltyGameFixture({ cancelTouchdown: true });
  assert.partialDeepStrictEqual(calculateGameStats(cancelled).teams[0], {
    rushAttempts: 0,
    rushYards: 0,
    rushTouchdowns: 0,
    rushTouchdowns40Plus: 0,
    totalYards: 0,
  });
  roundTrips.push(cancelled);
  const conversion = buildClosingGameFixture({ conversion: 'twoPointConversion' });
  assert.partialDeepStrictEqual(calculateGameStats(conversion).teams[0], {
    rushAttempts: 1,
    rushYards: 80,
    rushTouchdowns: 1,
  });
  roundTrips.push(conversion);
  const split = buildTurnoverSplitFixture();
  const stats = calculateGameStats(split);
  assert.partialDeepStrictEqual(stats.teams[0], {
    passAttempts: 1,
    interceptionsThrown: 1,
    turnovers: 1,
    rushYards: 0,
    totalYards: 0,
  });
  assert.partialDeepStrictEqual(stats.teams[1], {
    fumbles: 1,
    fumblesLost: 1,
    turnovers: 1,
    rushYards: 0,
    totalYards: 0,
  });
  roundTrips.push(split);
  const recovery = buildPlayTypeGameFixture({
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
      'playerOutbounds(T)',
    ],
    caseOptions: { eventYards: { 6: 6 }, namedRecoveryTackles: true },
  });
  assert.partialDeepStrictEqual(calculateGameStats(recovery).teams[1], { fumbles: 1, rushYards: 0, totalYards: 0 });
  roundTrips.push(recovery);
  await checkStatsRoundTrips(roundTrips);
});

dbTest('Game longest combines movement within each action but never sums separate actions', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const example of [
    { fixture: buildTwoRushFixture(), expected: { rushAttempts: 2, rushYards: 13, rushLong: 8 } },
    {
      fixture: buildTwoRushFixture({ firstYards: -3, secondYards: -2 }),
      expected: { rushAttempts: 2, rushYards: -5, rushLong: -2 },
    },
    {
      fixture: buildPlayTypeGameFixture({
        game: caseGame,
        playType: 'rush',
        branch: ['snap', 'handoff', 'run', 'fumble', 'fumbleRecovered', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
        caseOptions: { eventYards: { 4: 5, 6: -3 }, namedRecoveryTackles: true },
      }),
      expected: { rushAttempts: 1, rushYards: 10, rushLong: 10, fumbles: 2 },
    },
  ]) {
    const stats = calculateGameStats(example.fixture);
    assert.partialDeepStrictEqual(
      stats.players.find(p => p.playerId === 'pl1001'),
      example.expected,
    );
    assert.partialDeepStrictEqual(stats.teams[0], example.expected);
    roundTrips.push(example.fixture);
    assert.deepEqual(
      calculateGameStats({
        ...example.fixture,
        events: [...example.fixture.events].reverse(),
        plays: [...example.fixture.plays].reverse(),
        players: [...example.fixture.players].reverse(),
      }),
      stats,
    );
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('incomplete depth, unnamed targets, and kick-travel distance never become offensive yards', async () => {
  const roundTrips: RoundTripCase[] = [];
  const incomplete = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passIncomplete'],
    caseOptions: { eventYards: { 2: 22 } },
  });
  incomplete.events = incomplete.events.map(e =>
    e.eventName === 'passIncomplete' ? parseEvent({ ...e, relatedPlayerId: null, relatedPlayerTeamId: null }) : e,
  );
  incomplete.plays = incomplete.plays.map(p => parsePlay({ ...p, relatedPlayerId: null, relatedPlayerTeamId: null }));
  const stats = calculateGameStats(incomplete);
  assert.partialDeepStrictEqual(stats.teams[0], { passAttempts: 1, passYards: 0, totalYards: 0 });
  assert.equal(
    stats.players.reduce((n, p) => n + p.targets, 0),
    0,
  );
  roundTrips.push(incomplete);
  for (const example of [
    { playType: 'punt', branch: ['snap', 'punt', 'puntBlocked', 'possessionChange'] },
    { playType: 'fieldGoal', branch: ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'] },
  ] satisfies { playType: import('../src/football-entities.ts').PlayType; branch: string[] }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
      rushAttempts: 0,
      rushYards: 0,
      rushLong: 0,
      totalYards: 0,
    });
    roundTrips.push(fixture);
  }
  await checkStatsRoundTrips(roundTrips);
});

dbTest('a later lost fumble belongs to its actual carrier while earlier passing credit remains', async () => {
  const roundTrips: RoundTripCase[] = [];
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'fumble',
    branch: [
      'snap',
      'dropback',
      'passComplete',
      'fumble',
      'fumbleRecovered',
      'fumble',
      'fumbleLost(B)',
      'possessionChange',
      'tackleInbounds',
    ],
    caseOptions: { eventYards: { 4: 5 } },
  });
  fixture.events = fixture.events.map(e =>
    e.eventName === 'fumbleRecovered'
      ? parseEvent({ ...e, relatedPlayerId: 'pl1002' })
      : e.eventOrder === 6
        ? parseEvent({ ...e, mainPlayerId: 'pl1002' })
        : e,
  );
  fixture.plays = fixture.plays.map(p => parsePlay({ ...p, mainPlayerId: 'pl1002' }));
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1000'),
    { passYards: 8, passLong: 8, passTouchdowns: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1001'),
    { receivingYards: 8, fumbles: 1, fumblesLost: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1002'),
    { offensiveFumbleReturnYards: 5, receptions: 0, fumbles: 1, fumblesLost: 1 },
  );
  assert.partialDeepStrictEqual(stats.teams[0], { fumbles: 2, fumblesLost: 1, totalYards: 8, turnovers: 1 });
  roundTrips.push(fixture);
  const negative = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { eventYards: { 4: -10 }, namedRecoveryTackles: true },
  });
  const negStats = calculateGameStats(negative);
  assert.partialDeepStrictEqual(negStats.teams[0], { passYards: -2, passLong: -2, netPassYards: -2, totalYards: -2 });
  assert.partialDeepStrictEqual(
    negStats.players.find(p => p.playerId === 'pl1001'),
    { receivingYards: -2, receivingLong: -2 },
  );
  roundTrips.push(negative);
  await checkStatsRoundTrips(roundTrips);
});

dbTest('offensive properties preserve signed values through public row parsers', async () => {
  const fixture = buildTwoRushFixture();
  const stats = calculateGameStats(fixture);
  const team = parseTeamGameStats({ ...stats.teams[0], rushYards: -3, rushLong: -3 });
  const row = teamGameStatsToRow(team);
  assert.equal(row.rush_yards, -3);
  assert.equal(row.rush_long, -3);
  assert.deepEqual(parseTeamGameStatsRow(JSON.parse(JSON.stringify(row))), team);
  const player = stats.players[0];
  for (const change of [{ passAttempts: -1 }, { rushYards: 0.5 }, { receivingYards: null }, { passLong: null }])
    assert.throws(() => parsePlayerGameStats({ ...player, ...change }), /Invalid game metric/);
  for (const change of [{ penalties: -1 }, { penalties: 0.5 }, { penaltyYards: null }])
    assert.throws(() => parseTeamGameStats({ ...team, ...change }), /Invalid game metric/);
  await withStoredGame(fixture, async db => {
    await insertUncheckedRow(db, 'fact_team_game_stats', { ...row });
    await assert.rejects(checkStoredDatabase(db, TYPESCRIPT_CALCULATORS), /Game Stats/);
    await db.run('DELETE FROM fact_team_game_stats');
    await assert.rejects(insertUncheckedRow(db, 'fact_team_game_stats', { ...row, penalties: -1 }), /Constraint/);
    await assert.rejects(
      insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(player), pass_attempts: -1 }),
      /Constraint/,
    );
  });
});

function scoringExamples() {
  const pass = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'twoPointConversion',
    branch: ['snap', 'dropback', 'passComplete', 'twoPointConversionGood'],
  });
  const rush = buildClosingGameFixture({ conversion: 'twoPointConversion' });
  const pick = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'interception',
    branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'touchdown'],
  });
  const failed = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'twoPointConversion',
    branch: ['snap', 'dropback', 'interception', 'twoPointConversionFailed'],
  });
  const incomplete = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'twoPointConversion',
    branch: ['snap', 'dropback', 'passIncomplete', 'twoPointConversionFailed'],
  });
  return { pass, rush, pick, failed, incomplete };
}

test('successful conversion credits follow the passer, receiver and runner', () => {
  const { pass, rush, failed, incomplete } = scoringExamples();
  for (const example of [failed, incomplete])
    assert.partialDeepStrictEqual(calculateGameStats(example).teams[0], {
      twoPointMade: 0,
      passTwoPointConversions: 0,
      rushTwoPointConversions: 0,
      interceptionsThrown: 0,
    });
  const stats = calculateGameStats(pass);
  assert.partialDeepStrictEqual(stats.teams[0], {
    twoPointMade: 1,
    passTwoPointConversions: 1,
    rushTwoPointConversions: 0,
    passAttempts: 0,
  });
  assert.equal(stats.players.find(p => p.playerId === 'pl1000')?.passTwoPointConversions, 1);
  assert.equal(stats.players.find(p => p.playerId === 'pl1001')?.receivingTwoPointConversions, 1);
  assert.partialDeepStrictEqual(calculateGameStats(rush).teams[0], { rushTwoPointConversions: 1, twoPointMade: 1 });
});

test('only a scoring interception return charges a pick six to the passer', () => {
  const { pick } = scoringExamples();
  assert.equal(calculateGameStats(buildCancelledInterceptionFixture()).teams[0].pickSixesThrown, 0);
  const alternate = scoringExamples().pick;
  alternate.events = alternate.events.map(e =>
    e.mainPlayerId === 'pl1000' ? parseEvent({ ...e, mainPlayerId: 'pl1001' }) : e,
  );
  alternate.plays = alternate.plays.map(p => parsePlay({ ...p, mainPlayerId: 'pl1001' }));
  assert.equal(calculateGameStats(alternate).players.find(p => p.playerId === 'pl1001')?.pickSixesThrown, 1);
  assert.equal(calculateGameStats(pick).players.find(p => p.playerId === 'pl1000')?.pickSixesThrown, 1);
  assert.equal(calculateGameStats(buildTurnoverSplitFixture()).teams[0].pickSixesThrown, 0);
});

function recoveredSack(yards: number, self: boolean, origin: 'sack' | 'dropback' = 'sack') {
  const game = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', ...(origin === 'sack' ? ['sack'] : []), 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { eventYards: { 2: -8, [origin === 'sack' ? 4 : 3]: yards }, namedRecoveryTackles: true },
  });
  if (self)
    game.events = game.events.map(e =>
      e.eventName === 'fumbleRecovered'
        ? parseEvent({ ...e, relatedPlayerId: 'pl1000' })
        : e.eventName === 'tackleInbounds'
          ? parseEvent({ ...e, mainPlayerId: 'pl1000' })
          : e,
    );
  return game;
}
function lostDropbackFumble() {
  const game = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'fumble',
    branch: ['snap', 'dropback', 'fumble', 'fumbleLost(B)', 'possessionChange', 'fumbleReturn', 'tackleInbounds'],
  });
  game.events = game.events.map(e =>
    e.eventName === 'fumble' ? parseEvent({ ...e, relatedPlayerId: 'pl1106', relatedPlayerTeamId: 'NE' }) : e,
  );
  return game;
}

test('a lost dropback fumble credits one sack and preserves the forced fumble', () => {
  const { teams, players } = calculateGameStats(lostDropbackFumble());
  assert.partialDeepStrictEqual(teams[0], {
    sacked: 1,
    sackedYards: 5,
    rushAttempts: 0,
    rushYards: 0,
    netPassYards: -5,
    fumbles: 1,
    fumblesLost: 1,
  });
  assert.partialDeepStrictEqual(
    players.find(p => p.playerId === 'pl1106'),
    {
      sacks: 1,
      forcedFumbles: 1,
      tacklesSolo: 1,
      tacklesForLoss: 1,
    },
  );
});

test('a direct dropback fumble counts as a sack unless the passer recovers and crosses scrimmage', () => {
  for (const [yards, loss, rush] of [
    [3, 5, 0],
    [8, 0, 0],
    [13, 0, 5],
  ]) {
    const { teams, players } = calculateGameStats(recoveredSack(yards, true, 'dropback'));
    const expected = {
      sacked: rush ? 0 : 1,
      sackedYards: loss,
      rushAttempts: rush ? 1 : 0,
      rushYards: rush,
      fumbles: 1,
    };
    assert.partialDeepStrictEqual(
      players.find(p => p.playerId === 'pl1000'),
      expected,
    );
    assert.partialDeepStrictEqual(teams[0], expected);
    assert.equal(teams[1].sacks, expected.sacked);
  }
  const { teams } = calculateGameStats(recoveredSack(13, false, 'dropback'));
  assert.partialDeepStrictEqual(teams[0], {
    sacked: 1,
    sackedYards: 0,
    rushAttempts: 0,
    offensiveFumbleReturnYards: 5,
  });
});
test('a passer recovering a sack fumble must cross scrimmage to earn a rush', () => {
  for (const [yards, loss, rush] of [
    [3, 5, 0],
    [8, 0, 0],
    [13, 0, 5],
  ]) {
    const { teams } = calculateGameStats(recoveredSack(yards, true));
    assert.partialDeepStrictEqual(teams[0], {
      sacked: rush ? 0 : 1,
      sackedYards: loss,
      rushAttempts: rush ? 1 : 0,
      rushYards: rush,
      fumbles: 1,
      fumbleRecoveries: 1,
    });
    assert.equal(teams[1].sacks, rush ? 0 : 1);
  }
});
test('teammate returns offset the sack loss before earning separate yards', () => {
  for (const [yards, loss, gain] of [
    [-2, 8, -2],
    [0, 8, 0],
    [3, 5, 0],
    [13, 0, 5],
  ]) {
    const { teams } = calculateGameStats(recoveredSack(yards, false));
    assert.partialDeepStrictEqual(teams[0], {
      sacked: 1,
      sackedYards: loss,
      rushYards: 0,
      totalYards: 0 - loss,
      offensiveFumbleReturns: 1,
      offensiveFumbleReturnYards: gain,
    });
  }
});

function longScore(distance: number, playType: 'pass' | 'rush') {
  return buildPlayTypeGameFixture({
    game: caseGame,
    playType,
    initialYardsToGoal: distance,
    branch:
      playType === 'pass' ? ['snap', 'dropback', 'passComplete', 'touchdown'] : ['snap', 'handoff', 'run', 'touchdown'],
    caseOptions: { eventYards: { 2: distance } },
  });
}
test('40-yard scores include the threshold for all three roles', () => {
  for (const distance of [39, 40, 41]) {
    const count = distance >= 40 ? 1 : 0;
    const pass = calculateGameStats(longScore(distance, 'pass'));
    assert.equal(pass.teams[0].passTouchdowns40Plus, count);
    assert.equal(pass.players.find(p => p.playerId === 'pl1001')?.receivingTouchdowns40Plus, count);
    assert.equal(calculateGameStats(longScore(distance, 'rush')).teams[0].rushTouchdowns40Plus, count);
  }
});
function changeRecoveryScorer(game: ReturnType<typeof buildPlayTypeGameFixture>) {
  game.events = game.events.map(e =>
    e.eventName === 'fumbleRecovered'
      ? parseEvent({ ...e, relatedPlayerId: 'pl1002' })
      : e.eventName === 'touchdown'
        ? parseEvent({ ...e, mainPlayerId: 'pl1002' })
        : e,
  );
}

function recoveryScore(playType: 'pass' | 'rush') {
  const game = buildPlayTypeGameFixture({
    game: caseGame,
    playType,
    initialYardsToGoal: playType === 'rush' ? 45 : 40,
    branch: [
      'snap',
      ...(playType === 'rush' ? ['handoff', 'run'] : ['dropback', 'passComplete']),
      'fumble',
      'fumbleRecovered',
      'touchdown',
    ],
    caseOptions: { eventYards: playType === 'rush' ? { 2: 20, 4: 25 } : { 2: 35, 4: 5 } },
  });
  if (playType === 'pass') changeRecoveryScorer(game);
  return game;
}
test('self-recovery counts toward a long score and teammate recovery ends passing credit', () => {
  assert.partialDeepStrictEqual(calculateGameStats(recoveryScore('rush')).teams[0], {
    rushYards: 45,
    rushTouchdowns40Plus: 1,
    offensiveFumbleReturns: 0,
  });
  assert.partialDeepStrictEqual(calculateGameStats(recoveryScore('pass')).teams[0], {
    passYards: 35,
    passTouchdowns40Plus: 0,
    passTouchdowns: 0,
    offensiveFumbleReturnTouchdowns: 1,
    offensiveFumbleReturnYards: 5,
  });
});
dbTest('SQL agrees on conversions, pick sixes, sacks and long scores', async () => {
  await checkStatsRoundTrips([
    ...Object.values(scoringExamples()),
    returnScoreAfterPick(),
    teammateScore('run'),
    teammateScore('sack'),
    recoveryScore('rush'),
    recoveryScore('pass'),
    ...[3, 8, 13].flatMap(y => [recoveredSack(y, true), recoveredSack(y, false)]),
    ...[3, 8, 13].flatMap(y => [recoveredSack(y, true, 'dropback'), recoveredSack(y, false, 'dropback')]),
    lostDropbackFumble(),
    longScore(39, 'pass'),
    longScore(40, 'pass'),
    longScore(41, 'rush'),
  ]);
});

function returnScoreAfterPick() {
  return buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'fumble',
    branch: ['fumble', 'fumbleLost(B)', 'possessionChange', 'fumbleReturn', 'touchdown'],
  });
}

test('a separate fumble return score after an interception is not a pick six', () => {
  const { teams } = calculateGameStats(returnScoreAfterPick());
  assert.partialDeepStrictEqual(teams[0], {
    pickSixesThrown: 0,
    offensiveFumbleReturnTouchdowns: 0,
    fumbleReturnTouchdowns: 1,
  });
});

function teammateScore(origin: 'run' | 'sack') {
  const game = buildPlayTypeGameFixture({
    game: caseGame,
    playType: origin === 'run' ? 'rush' : 'pass',
    initialYardsToGoal: 45,
    branch: ['snap', origin === 'run' ? 'handoff' : 'dropback', origin, 'fumble', 'fumbleRecovered', 'touchdown'],
    caseOptions: { eventYards: origin === 'run' ? { 2: 30, 4: 15 } : { 2: -8, 4: 53 } },
  });
  if (origin === 'run') changeRecoveryScorer(game);
  return game;
}

test('a teammate scoring after a run or sack earns only the recovery score', () => {
  for (const origin of ['run', 'sack'] as const) {
    const { teams } = calculateGameStats(teammateScore(origin));
    assert.partialDeepStrictEqual(teams[0], {
      offensiveFumbleReturnTouchdowns: 1,
      offensiveFumbleReturnYards: origin === 'run' ? 15 : 45,
      sacked: origin === 'run' ? 0 : 1,
      sackedYards: 0,
      rushTouchdowns: 0,
      rushTouchdowns40Plus: 0,
    });
  }
});

test('a 45-yard completion ending in a tackle earns no long touchdown', () => {
  const { teams, players } = calculateGameStats(
    buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'pass',
      branch: ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
      caseOptions: { eventYards: { 2: 45 } },
    }),
  );
  assert.partialDeepStrictEqual(teams[0], { passLong: 45, passTouchdowns40Plus: 0 });
  assert.equal(players.find(p => p.playerId === 'pl1001')?.receivingTouchdowns40Plus, 0);
});
