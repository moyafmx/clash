import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSimTeam, parseSimGame, parsePlayer, ratingKeys } from '../src/model.ts';

test('team names and regions are required and trimmed', () => {
  assert.deepEqual(parseSimTeam({ teamId: 'tm01', shortName: 'KC', teamName: '  Chiefs  ', region: '\tKansas City\n' }), { teamId: 'tm01', shortName: 'KC', teamName: 'Chiefs', region: 'Kansas City' });
  assert.throws(() => parseSimTeam({ teamId: 'tm01', shortName: 'KC', teamName: ' ', region: 'KC' }));
  assert.throws(() => parseSimTeam({ teamId: 'tm01', shortName: 'KC', teamName: 'Chiefs', region: ' ' }));
  assert.equal(parseSimTeam({ teamId: 'tm01', shortName: 'KC', teamName: 'A'.repeat(100), region: '\u00a0Kansas City\u2029' }).region, 'Kansas City');
});

test('validates team and game identities and distinct participants', () => {
  assert.equal(parseSimTeam({ teamId: 'tm01', shortName: 'CLE', teamName: 'Browns', region: 'Cleveland' }).teamId, 'tm01');
  assert.throws(() => parseSimTeam({ teamId: 'tm00', shortName: 'CLE', teamName: 'Browns', region: 'Cleveland' }));
  assert.throws(() => parseSimGame({ simGameId: 'sg0001', homeTeamId: 'tm01', awayTeamId: 'tm01' }));
});

test('accepts long snapper and rejects invalid position and ratings', () => {
  const keys = 'hgt stre spd endu thv thp tha bsc elu rtr hnd rbk pbk pcv tck prs rns kpw kac ppw pac'.split(' ');
  const player = { playerId: 'pl1000', playerName: 'Example Player', teamId: 'tm01', age: 25, injuryStatus: 'healthy', position: 'OL', detailedPosition: 'LS', playerUnit: 'kicking', baseRatings: Object.fromEntries(keys.map(key => [key, 50])) };
  assert.equal(parsePlayer(player).detailedPosition, 'LS');
  assert.equal('name' in parsePlayer({ ...player, name: 'Legacy' }), false);
  assert.equal('arbitrary' in parsePlayer({ ...player, baseRatings: { ...player.baseRatings, arbitrary: 'unexpected' } }).baseRatings, false);
  assert.throws(() => parsePlayer({ ...player, playerUnit: 'offense' }));
  assert.throws(() => parsePlayer({ ...player, baseRatings: { ...player.baseRatings, hgt: 101 } }));
});

test('checks documented primitive boundaries and all position combinations', () => {
  const keys = 'hgt stre spd endu thv thp tha bsc elu rtr hnd rbk pbk pcv tck prs rns kpw kac ppw pac'.split(' ');
  const baseRatings = Object.fromEntries(keys.map(key => [key, 0]));
  const player = { playerId: 'pl1000', playerName: 'Player', teamId: 'tm01', age: 0, injuryStatus: 'healthy', position: 'QB', detailedPosition: 'QB', playerUnit: 'offense', baseRatings };
  const positions = [['QB','QB','offense'], ['RB','RB','offense'], ['WR','WR','offense'], ['TE','TE','offense'], ...['LT','LG','C','RG','RT'].map(p => ['OL',p,'offense']), ['OL','LS','kicking'], ...['DE','DT','NT'].map(p => ['DL',p,'defense']), ...['LB','CB','FS','SS'].map(p => ['DP',p,'defense']), ['K','K','kicking'], ['K','P','kicking']];
  for (const [position, detailedPosition, playerUnit] of positions) assert.equal(parsePlayer({ ...player, position, detailedPosition, playerUnit }).detailedPosition, detailedPosition);
  for (const teamId of ['tm01', 'tm32']) assert.equal(parseSimTeam({ teamId, shortName: 'NE', teamName: 'Patriots', region: 'New England' }).teamId, teamId);
  for (const teamId of ['tm00', 'tm33', 'tm1', 'tm01\n']) assert.throws(() => parseSimTeam({ teamId, shortName: 'NE', teamName: 'Patriots', region: 'New England' }));
  for (const shortName of ['nE', 'N', 'NYYY', 'NE\n']) assert.throws(() => parseSimTeam({ teamId: 'tm01', shortName, teamName: 'Browns', region: 'Cleveland' }));
  for (const simGameId of ['sg0000', 'sg10000', 'sg0001\n']) assert.throws(() => parseSimGame({ simGameId, homeTeamId: 'tm01', awayTeamId: 'tm02' }));
  assert.equal(parseSimGame({ simGameId: 'sg9999', homeTeamId: 'tm01', awayTeamId: 'tm02' }).simGameId, 'sg9999');
  for (const invalid of [{ playerId: 'pl0999' }, { playerId: 'pl1000\n' }, { playerName: '  ' }, { playerName: 'a'.repeat(61) }, { age: -1 }, { age: 1.5 }, { age: 2147483648 }, { injuryStatus: 'unknown' }]) assert.throws(() => parsePlayer({ ...player, ...invalid }));
  assert.equal(parsePlayer({ ...player, playerId: 'pl9999', age: 2147483647, injuryStatus: 'injured' }).playerId, 'pl9999');
  for (const key of keys) {
    assert.throws(() => parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: -1 } }));
    assert.throws(() => parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: 101 } }));
    assert.throws(() => parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: 0.5 } }));
    assert.equal(parsePlayer({ ...player, baseRatings: { ...baseRatings, [key]: 100 } }).baseRatings[key], 100);
  }
});

test('rating validation cannot be weakened by modifying the exported key list', () => {
  assert.throws(() => ratingKeys.pop(), TypeError);
  assert.equal(ratingKeys.length, 21);
});
