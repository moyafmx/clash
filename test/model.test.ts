import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  checkOneGamePerTeamPerWeek,
  parseGame,
  parsePlayer,
  parseScheduledGame,
  parseTeam,
  ratingKeys,
} from '../src/football-entities.ts';
import { parseTeamRow } from '../src/rows.ts';

const KC = { teamCode: 'tm01', teamName: 'Chiefs', region: 'Kansas City', conference: 'AFC', division: 'WEST' };

test('team names and regions are required and trimmed', () => {
  assert.deepEqual(
    parseTeam({
      teamId: 'KC',
      teamCode: 'tm01',
      teamName: '  Chiefs  ',
      region: '\tKansas City\n',
      conference: 'AFC',
      division: 'WEST',
    }),
    { teamId: 'KC', teamCode: 'tm01', teamName: 'Chiefs', region: 'Kansas City', conference: 'AFC', division: 'WEST' },
  );
  assert.throws(
    () =>
      parseTeam({ teamId: 'KC', teamCode: 'tm01', teamName: ' ', region: 'KC', conference: 'AFC', division: 'WEST' }),
    /Invalid Team/,
  );
  assert.throws(
    () =>
      parseTeam({
        teamId: 'KC',
        teamCode: 'tm01',
        teamName: 'Chiefs',
        region: ' ',
        conference: 'AFC',
        division: 'WEST',
      }),
    /Invalid Team/,
  );
  assert.equal(
    parseTeam({
      teamId: 'KC',
      teamCode: 'tm01',
      teamName: 'A'.repeat(100),
      region: '\u00a0Kansas City\u2029',
      conference: 'AFC',
      division: 'WEST',
    }).region,
    'Kansas City',
  );
});

test('validates team and game identities and distinct participants', () => {
  assert.equal(
    parseTeam({
      teamId: 'CLE',
      teamCode: 'tm01',
      teamName: 'Browns',
      region: 'Cleveland',
      conference: 'AFC',
      division: 'NORTH',
    }).teamId,
    'CLE',
  );
  assert.throws(() =>
    parseTeam({
      teamId: 'CLE',
      teamCode: 'tm00',
      teamName: 'Browns',
      region: 'Cleveland',
      conference: 'AFC',
      division: 'NORTH',
    }),
  );
  assert.throws(
    () =>
      parseGame({
        leagueId: 'TEST',
        scheduledGameId: 'gm0001',
        gameId: 'gm0001',
        seasonId: '2026',
        week: 1,
        homeTeamId: 'CLE',
        awayTeamId: 'CLE',
        periodSeconds: 900,
      }),
    /Invalid Scheduled Game/,
  );
});

test('team ID is a legible abbreviation and team code is the former ID', () => {
  const team = {
    teamId: 'NE',
    teamCode: 'tm01',
    teamName: 'Patriots',
    region: 'New England',
    conference: 'AFC',
    division: 'EAST',
  };
  for (const teamId of ['NE', 'CLE']) assert.equal(parseTeam({ ...team, teamId }).teamId, teamId);
  for (const teamId of ['tm01', 'nE', 'N', 'NYYY', 'NE\n']) assert.throws(() => parseTeam({ ...team, teamId }));
  for (const teamCode of ['tm01', 'tm32']) assert.equal(parseTeam({ ...team, teamCode }).teamCode, teamCode);
  for (const teamCode of ['CLE', 'tm00', 'tm33', 'tm1', 'tm01\n'])
    assert.throws(() => parseTeam({ ...team, teamCode }));
  assert.throws(() => parseTeam({ ...team, teamCode: undefined }));
  assert.equal('shortName' in parseTeam({ ...team, shortName: 'NE' }), false);
});

test('a Team belongs to an uppercase NFL Conference and Division', () => {
  const team = { ...KC, teamId: 'KC' };
  for (const conference of ['AFC', 'NFC']) assert.equal(parseTeam({ ...team, conference }).conference, conference);
  for (const division of ['NORTH', 'SOUTH', 'EAST', 'WEST'])
    assert.equal(parseTeam({ ...team, division }).division, division);
  for (const conference of ['afc', 'AFL', undefined]) assert.throws(() => parseTeam({ ...team, conference }));
  for (const division of ['West', 'CENTRAL', undefined]) assert.throws(() => parseTeam({ ...team, division }));
});

test('the seed Teams follow the NFL alignment, four Teams in each Conference and Division', () => {
  const alignment: Record<string, string> = {
    'AFC EAST': 'BUF MIA NE NYJ',
    'AFC NORTH': 'BAL CIN CLE PIT',
    'AFC SOUTH': 'HOU IND JAX TEN',
    'AFC WEST': 'DEN KC LAC LV',
    'NFC EAST': 'DAL NYG PHI WSH',
    'NFC NORTH': 'CHI DET GB MIN',
    'NFC SOUTH': 'ATL CAR NO TB',
    'NFC WEST': 'ARZ LAR SEA SF',
  };
  const seeded: Record<string, string[]> = {};
  for (const row of JSON.parse(readFileSync('data/teams.json', 'utf8')) as unknown[]) {
    const team = parseTeamRow(row);
    const key = `${team.conference} ${team.division}`;
    seeded[key] = [...(seeded[key] ?? []), team.teamId].sort();
  }
  assert.deepEqual(Object.fromEntries(Object.entries(seeded).map(([key, ids]) => [key, ids.join(' ')])), alignment);
});

test('game IDs use the gm prefix and reference team IDs', () => {
  for (const gameId of ['gm0001', 'gm9999'])
    assert.equal(
      parseGame({
        leagueId: 'TEST',
        scheduledGameId: gameId,
        gameId,
        seasonId: '2026',
        week: 1,
        homeTeamId: 'CLE',
        awayTeamId: 'NE',
        periodSeconds: 900,
      }).gameId,
      gameId,
    );
  for (const gameId of ['gm0000', 'gm10000', 'gm0001\n', 'sg0001'])
    assert.throws(() =>
      parseGame({
        leagueId: 'TEST',
        scheduledGameId: gameId,
        gameId,
        seasonId: '2026',
        week: 1,
        homeTeamId: 'CLE',
        awayTeamId: 'NE',
        periodSeconds: 900,
      }),
    );
  assert.throws(() =>
    parseGame({
      leagueId: 'TEST',
      scheduledGameId: 'gm0001',
      gameId: 'gm0001',
      seasonId: '2026',
      week: 1,
      homeTeamId: 'tm01',
      awayTeamId: 'tm02',
      periodSeconds: 900,
    }),
  );
});

test('a Scheduled Game requires a Season label and a Week from 1 to 18', () => {
  const game = { scheduledGameId: 'gm0001', seasonId: '2026', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' };
  for (const seasonId of ['2026', 'TEST', '2026-TEST', '9', 'A'.repeat(20)])
    assert.equal(parseScheduledGame({ ...game, seasonId }).seasonId, seasonId);
  for (const seasonId of ['', 'test', '-TEST', 'TEST 2', 'A'.repeat(21), 'TEST\n', 2026, undefined])
    assert.throws(() => parseScheduledGame({ ...game, seasonId }), /Invalid Scheduled Game/);
  for (const week of [1, 18]) assert.equal(parseScheduledGame({ ...game, week }).week, week);
  for (const week of [0, 19, 1.5, '1', undefined])
    assert.throws(() => parseScheduledGame({ ...game, week }), /Invalid Scheduled Game/);
});

test('a Team has at most one Scheduled Game per Week of a Season', () => {
  const game = (scheduledGameId: string, homeTeamId: string, awayTeamId: string, week = 1, seasonId = '2026') =>
    parseScheduledGame({ scheduledGameId, seasonId, week, homeTeamId, awayTeamId });
  checkOneGamePerTeamPerWeek([
    game('gm0001', 'CLE', 'NE'),
    game('gm0002', 'KC', 'DEN'),
    game('gm0003', 'CLE', 'NE', 2),
    game('gm0004', 'CLE', 'NE', 1, 'TEST'),
  ]);
  assert.throws(() => checkOneGamePerTeamPerWeek([game('gm0001', 'CLE', 'NE'), game('gm0002', 'CLE', 'KC')]), /CLE/);
  assert.throws(() => checkOneGamePerTeamPerWeek([game('gm0001', 'CLE', 'NE'), game('gm0002', 'KC', 'NE')]), /NE/);
  assert.throws(
    () => checkOneGamePerTeamPerWeek([game('gm0001', 'CLE', 'NE'), game('gm0002', 'KC', 'CLE')]),
    /Team CLE plays both gm0001 and gm0002 in Season 2026, Week 1/,
  );
});

test('accepts long snapper and rejects invalid position and ratings', () => {
  const player = {
    seasonId: 'TEST',
    playerId: 'pl1000',
    playerName: 'Example Player',
    teamId: 'CLE',
    age: 25,
    position: 'OL',
    detailedPosition: 'LS',
    playerUnit: 'kicking',
    baseRatings: Object.fromEntries(ratingKeys.map(key => [key, 50])),
  };
  assert.equal(parsePlayer(player).detailedPosition, 'LS');
  assert.equal('name' in parsePlayer({ ...player, name: 'Legacy' }), false);
  assert.equal(
    'arbitrary' in
      parsePlayer({ ...player, baseRatings: { ...player.baseRatings, arbitrary: 'unexpected' } }).baseRatings,
    false,
  );
  assert.throws(() => parsePlayer({ ...player, playerUnit: 'offense' }));
  assert.throws(() => parsePlayer({ ...player, baseRatings: { ...player.baseRatings, hgt: 101 } }));
  assert.throws(() => parsePlayer({ ...player, teamId: 'tm01' }));
});

test('checks documented primitive boundaries and all position combinations', () => {
  const baseRatings = Object.fromEntries(ratingKeys.map(key => [key, 0]));
  const player = {
    seasonId: 'TEST',
    playerId: 'pl1000',
    playerName: 'Player',
    teamId: 'NE',
    age: 0,
    position: 'QB',
    detailedPosition: 'QB',
    playerUnit: 'offense',
    baseRatings,
  };
  const positions = [
    ['QB', 'QB', 'offense'],
    ['RB', 'RB', 'offense'],
    ['WR', 'WR', 'offense'],
    ['TE', 'TE', 'offense'],
    ...['LT', 'LG', 'C', 'RG', 'RT'].map(p => ['OL', p, 'offense']),
    ['OL', 'LS', 'kicking'],
    ...['DE', 'DT', 'NT'].map(p => ['DL', p, 'defense']),
    ...['LB', 'CB', 'FS', 'SS'].map(p => ['DP', p, 'defense']),
    ['K', 'K', 'kicking'],
    ['K', 'P', 'kicking'],
  ];
  for (const [position, detailedPosition, playerUnit] of positions)
    assert.equal(parsePlayer({ ...player, position, detailedPosition, playerUnit }).detailedPosition, detailedPosition);
  for (const invalid of [
    { playerId: 'pl0999' },
    { playerId: 'pl1000\n' },
    { playerName: '  ' },
    { playerName: 'a'.repeat(61) },
    { age: -1 },
    { age: 1.5 },
    { age: 2147483648 },
  ])
    assert.throws(() => parsePlayer({ ...player, ...invalid }));
  assert.equal(parsePlayer({ ...player, playerId: 'pl9999', age: 2147483647 }).playerId, 'pl9999');
  for (const key of ratingKeys) {
    assert.throws(() => parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: -1 } }));
    assert.throws(() => parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: 101 } }));
    assert.throws(() => parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: 0.5 } }));
    assert.equal(parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: 100 } }).baseRatings[key], 100);
  }
});

test('rating validation cannot be weakened by modifying the exported key list', () => {
  // @ts-expect-error ratingKeys is read-only in its type; this proves it is also frozen at runtime.
  assert.throws(() => ratingKeys.pop(), TypeError);
  assert.equal(ratingKeys.length, 21);
});
