import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseEvent, parsePlay, parsePlayerGameStats, parseTeamGameStats } from '../src/model.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import {
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildTurnoverSplitFixture,
  buildTwoRushFixture,
} from './support/game-fixtures.ts';
import { insertRow, withStoredGame } from './support/game-stats-db.ts';
import { caseGame } from './support/play-cases.ts';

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
  assert.equal(passer.gamesPlayed, 1);
  assert.equal(receiver.gamesPlayed, 1);
  assert.equal(stats.teams[0].passYards, 8);
  assert.equal(stats.teams[0].netPassYards, 8);
  assert.equal(stats.teams[0].totalYards, 8);
  assert.equal(stats.teams[0].unassignedPassYards, 0);
  assert.equal(stats.teams[0].unassignedPassLong, null);
});

test('SQL independently calculates offensive passing rows', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
  });
  await withStoredGame(fixture, async db => {
    const expected = calculateGameStats(fixture);
    const players = (
      await db.runAndReadAll(readFileSync('database/calculate-player-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    const teams = (
      await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    assert.deepEqual(players.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(teams.map(parseTeamGameStatsRow), expected.teams);
  });
});

test('ordinary rushes, kneels, incompletions, sacks, and interceptions retain their distinct statistics', async () => {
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
      expected: { rushAttempts: 1, rushYards: -1, rushLong: -1, gamesPlayed: 1 },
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
    playType: import('../src/model.ts').PlayType;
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
    await checkSql(fixture);
  }
});

async function checkSql(fixture: ReturnType<typeof buildPlayTypeGameFixture>) {
  await withStoredGame(fixture, async db => {
    const expected = calculateGameStats(fixture);
    const players = (
      await db.runAndReadAll(readFileSync('database/calculate-player-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    const teams = (
      await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    assert.deepEqual(players.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(teams.map(parseTeamGameStatsRow), expected.teams);
    for (const row of players)
      await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(parsePlayerGameStatsRow(row)) });
    for (const row of teams)
      await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(parseTeamGameStatsRow(row)) });
    const storedPlayers = (
      await db.runAndReadAll('SELECT * FROM fact_player_game_stats ORDER BY player_id')
    ).getRowObjectsJson();
    assert.deepEqual(storedPlayers.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(
      JSON.parse(JSON.stringify(expected.players.map(playerGameStatsToRow))).map(parsePlayerGameStatsRow),
      expected.players,
    );
    await checkStoredDatabase(db);
  });
}

test('own recoveries continue offensive yards and touchdown families without extra attempts or receptions', async () => {
  const examples: {
    playType: import('../src/model.ts').PlayType;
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
      expected: { rushAttempts: 1, rushYards: -8, rushLong: -8, sacked: 0, fumbles: 1 },
      carrier: { rushYards: 9, rushLong: 9, rushAttempts: 0 },
      team: { totalYards: 1, rushLong: 9 },
    },
    {
      playType: 'pass',
      branch: ['snap', 'dropback', 'sack', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
      caseOptions: { eventYards: { 4: 9 } },
      expected: { sacked: 1, sackedYards: 7, fumbles: 1, rushAttempts: 0 },
      carrier: { rushYards: 9, rushAttempts: 0 },
      team: { netPassYards: -7, totalYards: 2 },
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
    await checkSql(fixture);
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
    { passYards: 60, passLong: 60, passTouchdowns: 1 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1001'),
    { receivingYards: 8, receivingLong: 8, receptions: 1, receivingTouchdowns: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1002'),
    { receivingYards: 52, receivingLong: 52, receptions: 0, targets: 0, receivingTouchdowns: 1, rushYards: 0 },
  );
  await checkSql(fixture);
});

test('cancellation, conversions, and opponent returns do not inflate offensive production', async () => {
  const cancelled = buildPenaltyGameFixture({ cancelTouchdown: true });
  assert.partialDeepStrictEqual(calculateGameStats(cancelled).teams[0], {
    rushAttempts: 0,
    rushYards: 0,
    rushTouchdowns: 0,
    totalYards: 0,
  });
  await checkSql(cancelled);
  const conversion = buildClosingGameFixture({ conversion: 'twoPointConversion' });
  assert.partialDeepStrictEqual(calculateGameStats(conversion).teams[0], {
    rushAttempts: 1,
    rushYards: 80,
    rushTouchdowns: 1,
  });
  await checkSql(conversion);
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
  await checkSql(split);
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
      'tackleOutbounds',
    ],
    caseOptions: { eventYards: { 6: 6 }, namedRecoveryTackles: true },
  });
  assert.partialDeepStrictEqual(calculateGameStats(recovery).teams[1], { fumbles: 1, rushYards: 0, totalYards: 0 });
  await checkSql(recovery);
});

test('Game longest combines movement within each action but never sums separate actions', async () => {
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
    await checkSql(example.fixture);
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
});

test('incomplete depth, unnamed targets, and kick-travel distance never become offensive yards', async () => {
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
  await checkSql(incomplete);
  for (const example of [
    { playType: 'punt', branch: ['snap', 'punt', 'puntBlocked', 'puntRecovered', 'tackleInbounds'] },
    {
      playType: 'fieldGoal',
      branch: ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'fieldGoalRecovered', 'tackleInbounds'],
    },
  ] satisfies { playType: import('../src/model.ts').PlayType; branch: string[] }[]) {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, ...example });
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
      rushAttempts: 0,
      rushYards: 0,
      rushLong: 0,
      totalYards: 0,
    });
    await checkSql(fixture);
  }
});

test('a later lost fumble belongs to its actual carrier while earlier passing credit remains', async () => {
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
    { passYards: 13, passLong: 13, passTouchdowns: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1001'),
    { receivingYards: 8, fumbles: 1, fumblesLost: 0 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1002'),
    { receivingYards: 5, receptions: 0, fumbles: 1, fumblesLost: 1 },
  );
  assert.partialDeepStrictEqual(stats.teams[0], { fumbles: 2, fumblesLost: 1, totalYards: 13, turnovers: 1 });
  await checkSql(fixture);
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
  await checkSql(negative);
});

test('offensive properties preserve signed values and explicit unassigned credit through public row parsers', async () => {
  const fixture = buildTwoRushFixture();
  const stats = calculateGameStats(fixture);
  const team = parseTeamGameStats({ ...stats.teams[0], unassignedPassYards: -3, unassignedPassLong: -3 });
  const row = teamGameStatsToRow(team);
  assert.equal(row.unassigned_pass_yards, -3);
  assert.equal(row.unassigned_pass_long, -3);
  assert.deepEqual(parseTeamGameStatsRow(JSON.parse(JSON.stringify(row))), team);
  const player = stats.players[0];
  for (const change of [{ passAttempts: -1 }, { rushYards: 0.5 }, { receivingYards: null }, { passLong: null }])
    assert.throws(() => parsePlayerGameStats({ ...player, ...change }), /Invalid offensive/);
  for (const change of [{ unassignedPassAttempts: -1 }, { unassignedRushLong: 0.5 }, { unassignedPassYards: null }])
    assert.throws(() => parseTeamGameStats({ ...team, ...change }), /Invalid offensive/);
  await withStoredGame(fixture, async db => {
    await insertRow(db, 'fact_team_game_stats', { ...row });
    await assert.rejects(checkStoredDatabase(db), /Game Stats/);
    await db.run('DELETE FROM fact_team_game_stats');
    await assert.rejects(insertRow(db, 'fact_team_game_stats', { ...row, unassigned_pass_attempts: -1 }), /Constraint/);
    await assert.rejects(
      insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(player), pass_attempts: -1 }),
      /Constraint/,
    );
  });
});
