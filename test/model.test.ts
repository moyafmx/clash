import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkOneGamePerTeamPerWeek,
  parseGame,
  parsePlayer,
  parseScheduledGame,
  parseTeam,
  ratingKeys,
} from '../src/football-entities.ts';

test('team names and regions are required and trimmed', () => {
  assert.deepEqual(parseTeam({ teamId: 'KC', teamCode: 'tm01', teamName: '  Chiefs  ', region: '\tKansas City\n' }), {
    teamId: 'KC',
    teamCode: 'tm01',
    teamName: 'Chiefs',
    region: 'Kansas City',
  });
  assert.throws(() => parseTeam({ teamId: 'KC', teamCode: 'tm01', teamName: ' ', region: 'KC' }), /Invalid Team/);
  assert.throws(() => parseTeam({ teamId: 'KC', teamCode: 'tm01', teamName: 'Chiefs', region: ' ' }), /Invalid Team/);
  assert.equal(
    parseTeam({ teamId: 'KC', teamCode: 'tm01', teamName: 'A'.repeat(100), region: '\u00a0Kansas City\u2029' }).region,
    'Kansas City',
  );
});

test('validates team and game identities and distinct participants', () => {
  assert.equal(parseTeam({ teamId: 'CLE', teamCode: 'tm01', teamName: 'Browns', region: 'Cleveland' }).teamId, 'CLE');
  assert.throws(() => parseTeam({ teamId: 'CLE', teamCode: 'tm00', teamName: 'Browns', region: 'Cleveland' }));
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
      }),
    /Invalid Scheduled Game/,
  );
});

test('team ID is a legible abbreviation and team code is the former ID', () => {
  const team = { teamId: 'NE', teamCode: 'tm01', teamName: 'Patriots', region: 'New England' };
  for (const teamId of ['NE', 'CLE']) assert.equal(parseTeam({ ...team, teamId }).teamId, teamId);
  for (const teamId of ['tm01', 'nE', 'N', 'NYYY', 'NE\n']) assert.throws(() => parseTeam({ ...team, teamId }));
  for (const teamCode of ['tm01', 'tm32']) assert.equal(parseTeam({ ...team, teamCode }).teamCode, teamCode);
  for (const teamCode of ['CLE', 'tm00', 'tm33', 'tm1', 'tm01\n'])
    assert.throws(() => parseTeam({ ...team, teamCode }));
  assert.throws(() => parseTeam({ teamId: 'NE', teamName: 'Patriots', region: 'New England' }));
  assert.equal('shortName' in parseTeam({ ...team, shortName: 'NE' }), false);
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
    injuryStatus: 'healthy',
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
    injuryStatus: 'healthy',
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
    { injuryStatus: 'unknown' },
  ])
    assert.throws(() => parsePlayer({ ...player, ...invalid }));
  assert.equal(
    parsePlayer({ ...player, playerId: 'pl9999', age: 2147483647, injuryStatus: 'injured' }).playerId,
    'pl9999',
  );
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
