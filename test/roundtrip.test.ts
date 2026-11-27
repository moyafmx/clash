import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DuckDBValue } from '@duckdb/node-api';
import { DuckDBInstance } from '@duckdb/node-api';
import { parseGame, parsePlayer, parseTeam, ratingKeys } from '../src/model.ts';
import { gameToRow, parseGameRow, parsePlayerRow, parseTeamRow, playerToRow, teamToRow } from '../src/rows.ts';

type Row = Record<string, unknown>;

// Loads rows, in order, into an in-memory DuckDB built from the real schema and returns each table's rows as read back.
async function throughDuckDb(tables: [table: string, rows: object[]][]): Promise<Record<string, Row[]>> {
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    await connection.run(readFileSync('database/schema.sql', 'utf8'));
    const output: Record<string, Row[]> = {};
    for (const [table, rows] of tables) {
      const columns = Object.keys(rows[0]);
      const insert = await connection.prepare(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      );
      await connection.run('BEGIN TRANSACTION');
      for (const row of rows) {
        insert.bind(columns.map(column => (row as Record<string, DuckDBValue>)[column]));
        await insert.run();
      }
      await connection.run('COMMIT');
      const reader = await connection.runAndReadAll(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY 1`);
      output[table] = reader.getRowObjectsJson();
    }
    return output;
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

test('Team, Game, and Player survive a JSON and DuckDB round trip', async () => {
  const home = parseTeam({ teamId: 'CLE', teamCode: 'tm01', teamName: ' Browns ', region: ' Cleveland ' });
  const away = parseTeam({ teamId: 'NE', teamCode: 'tm02', teamName: 'Patriots', region: 'New England' });
  const game = parseGame({ gameId: 'gm0001', homeTeamId: home.teamId, awayTeamId: away.teamId });
  const player = parsePlayer({
    playerId: 'pl1000',
    playerName: 'Example Player',
    teamId: home.teamId,
    age: 25,
    injuryStatus: 'healthy',
    position: 'OL',
    detailedPosition: 'LS',
    playerUnit: 'kicking',
    baseRatings: Object.fromEntries(ratingKeys.map((key, index) => [key, index])),
  });
  const output = await throughDuckDb([
    ['dim_teams', [teamToRow(home), teamToRow(away)]],
    ['dim_games', [gameToRow(game)]],
    ['dim_players', [playerToRow(player)]],
  ]);
  assert.deepEqual(output.dim_teams.map(parseTeamRow), [home, away]);
  assert.deepEqual(output.dim_games.map(parseGameRow), [game]);
  assert.deepEqual(output.dim_players.map(parsePlayerRow), [player]);
});

test('every seeded Team and Player loads with resolved references', async () => {
  const teamRows: Row[] = JSON.parse(readFileSync('data/teams.json', 'utf8'));
  const playerRows: Row[] = JSON.parse(readFileSync('data/players.json', 'utf8'));
  // References hold the legible team ID, never a former tm-format code.
  assert.deepEqual(
    playerRows.filter(row => /^tm/.test(String(row.team_id))),
    [],
  );
  const teams = teamRows.map(parseTeamRow);
  const players = playerRows.map(parsePlayerRow);
  assert.equal(teams.length, 32);
  assert.ok(players.length > 0);
  const output = await throughDuckDb([
    ['dim_teams', teams.map(teamToRow)],
    ['dim_players', players.map(playerToRow)],
  ]);
  assert.equal(output.dim_teams.length, 32);
  assert.equal(output.dim_players.length, players.length);
});
