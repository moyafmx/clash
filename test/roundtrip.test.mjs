import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseTeam, parseGame, parsePlayer } from '../src/model.ts';
import { teamToRow, gameToRow, playerToRow, parseTeamRow, parseGameRow, parsePlayerRow } from '../src/rows.ts';

// Loads rows, in order, into DuckDB built from the real schema and returns each table's rows as read back.
function throughDuckDb(tables) {
  const program = `import json, sys, duckdb
from pathlib import Path
tables=json.load(sys.stdin)
c=duckdb.connect(':memory:')
c.execute(Path('database/schema.sql').read_text())
out={}
for table, rows in tables:
    columns=list(rows[0])
    c.executemany('INSERT INTO '+table+' ('+','.join(columns)+') VALUES ('+','.join('?' for _ in columns)+')', [[row[k] for k in columns] for row in rows])
    out[table]=[dict(zip(columns, r)) for r in c.execute('SELECT '+','.join(columns)+' FROM '+table+' ORDER BY 1').fetchall()]
print(json.dumps(out))`;
  const result = spawnSync('python3', ['-c', program], { input: JSON.stringify(tables), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('Team, Game, and Player survive a JSON and DuckDB round trip', () => {
  const keys = 'hgt stre spd endu thv thp tha bsc elu rtr hnd rbk pbk pcv tck prs rns kpw kac ppw pac'.split(' ');
  const home = parseTeam({ teamId: 'CLE', teamCode: 'tm01', teamName: ' Browns ', region: ' Cleveland ' });
  const away = parseTeam({ teamId: 'NE', teamCode: 'tm02', teamName: 'Patriots', region: 'New England' });
  const game = parseGame({ gameId: 'gm0001', homeTeamId: home.teamId, awayTeamId: away.teamId });
  const player = parsePlayer({ playerId: 'pl1000', playerName: 'Example Player', teamId: home.teamId, age: 25, injuryStatus: 'healthy', position: 'OL', detailedPosition: 'LS', playerUnit: 'kicking', baseRatings: Object.fromEntries(keys.map((key, index) => [key, index])) });
  const output = throughDuckDb([
    ['dim_teams', [teamToRow(home), teamToRow(away)]],
    ['dim_games', [gameToRow(game)]],
    ['dim_players', [playerToRow(player)]],
  ]);
  assert.deepEqual(output.dim_teams.map(parseTeamRow), [home, away]);
  assert.deepEqual(output.dim_games.map(parseGameRow), [game]);
  assert.deepEqual(output.dim_players.map(parsePlayerRow), [player]);
});

test('every seeded Team and Player loads with resolved references', () => {
  const teams = JSON.parse(readFileSync('data/teams.json', 'utf8')).map(parseTeamRow);
  const players = JSON.parse(readFileSync('data/players.json', 'utf8')).map(parsePlayerRow);
  assert.equal(teams.length, 32);
  assert.ok(players.length > 0);
  const output = throughDuckDb([
    ['dim_teams', teams.map(teamToRow)],
    ['dim_players', players.map(playerToRow)],
  ]);
  assert.equal(output.dim_teams.length, 32);
  assert.equal(output.dim_players.length, players.length);
  const teamIds = new Set(teams.map(team => team.teamId));
  assert.ok(players.every(player => teamIds.has(player.teamId)));
});
