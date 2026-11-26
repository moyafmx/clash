import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { parseSimTeam, parsePlayer } from '../src/model.ts';
import { teamToRow, playerToRow, parseTeamRow, parsePlayerRow } from '../src/rows.ts';

test('Team and Player survive a JSON and DuckDB round trip', () => {
  const keys = 'hgt stre spd endu thv thp tha bsc elu rtr hnd rbk pbk pcv tck prs rns kpw kac ppw pac'.split(' ');
  const team = parseSimTeam({ teamId: 'tm01', shortName: 'KC', teamName: ' Chiefs ', region: ' Kansas City ' });
  const player = parsePlayer({ playerId: 'pl1000', playerName: 'Example Player', teamId: team.teamId, age: 25, injuryStatus: 'healthy', position: 'OL', detailedPosition: 'LS', playerUnit: 'kicking', baseRatings: Object.fromEntries(keys.map((key, index) => [key, index])) });
  const program = `import json, sys, duckdb
from pathlib import Path
data=json.load(sys.stdin)
c=duckdb.connect(':memory:')
c.execute(Path('database/schema.sql').read_text())
for table, item in [('sim_teams', data['team']), ('players', data['player'])]:
    columns=list(item)
    c.execute('INSERT INTO '+table+' ('+','.join(columns)+') VALUES ('+','.join('?' for _ in columns)+')', [item[k] for k in columns])
    result=c.execute('SELECT '+','.join(columns)+' FROM '+table).fetchone()
    data[table]=dict(zip(columns, result))
print(json.dumps({'team':data['sim_teams'], 'player':data['players']}))`;
  const result = spawnSync('python3', ['-c', program], { input: JSON.stringify({ team: teamToRow(team), player: playerToRow(player) }), encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.deepEqual(parseTeamRow(output.team), team);
  assert.deepEqual(parsePlayerRow(output.player), player);
});
