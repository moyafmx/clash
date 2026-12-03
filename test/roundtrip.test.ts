import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DuckDBValue } from '@duckdb/node-api';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkOneGamePerTeamPerWeek, parseGame, parsePlayer, parseTeam, ratingKeys } from '../src/football-entities.ts';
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
  const game = parseGame({
    gameId: 'gm0001',
    seasonId: 'TEST',
    week: 18,
    homeTeamId: home.teamId,
    awayTeamId: away.teamId,
  });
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

test('the database rejects invalid Season and Week values and a second home or away Game in a Week', async () => {
  const teams = ['CLE', 'NE', 'KC'].map((teamId, index) => ({
    team_id: teamId,
    team_code: `tm0${index + 1}`,
    team_name: `Team ${teamId}`,
    region: `Region ${teamId}`,
  }));
  const game = { game_id: 'gm0001', season_id: '2026', week: 1, home_team_id: 'CLE', away_team_id: 'NE' };
  const load = (games: object[]) =>
    throughDuckDb([
      ['dim_teams', teams],
      ['dim_games', games],
    ]);
  await load([game, { ...game, game_id: 'gm0002', home_team_id: 'KC', away_team_id: 'CLE' }]);
  for (const bad of [{ season_id: 'test' }, { season_id: 'A'.repeat(21) }, { week: 0 }, { week: 19 }])
    await assert.rejects(load([{ ...game, ...bad }]), /Constraint Error/);
  await assert.rejects(load([game, { ...game, game_id: 'gm0002', away_team_id: 'KC' }]), /Constraint Error/);
  await assert.rejects(load([game, { ...game, game_id: 'gm0002', home_team_id: 'KC' }]), /Constraint Error/);
});

test('every seeded Team, Player, and Game loads with resolved references', async () => {
  const teamRows: Row[] = JSON.parse(readFileSync('data/teams.json', 'utf8'));
  const playerRows: Row[] = JSON.parse(readFileSync('data/players.json', 'utf8'));
  const gameRows: Row[] = JSON.parse(readFileSync('data/games.json', 'utf8'));
  // References hold the legible team ID, never a former tm-format code.
  assert.deepEqual(
    playerRows.filter(row => /^tm/.test(String(row.team_id))),
    [],
  );
  const teams = teamRows.map(parseTeamRow);
  const players = playerRows.map(parsePlayerRow);
  const games = gameRows.map(parseGameRow);
  checkOneGamePerTeamPerWeek(games);
  assert.equal(teams.length, 32);
  assert.ok(players.length > 0);
  const output = await throughDuckDb([
    ['dim_teams', teams.map(teamToRow)],
    ['dim_players', players.map(playerToRow)],
    ['dim_games', games.map(gameToRow)],
  ]);
  assert.equal(output.dim_teams.length, 32);
  assert.equal(output.dim_players.length, players.length);
  assert.deepEqual(output.dim_games.map(parseGameRow), games);
});

test('the 2026 Season has 18 Weeks in which every Team plays 17 Games and has one bye', () => {
  const games = (JSON.parse(readFileSync('data/games.json', 'utf8')) as Row[]).map(parseGameRow);
  const season = games.filter(game => game.seasonId === '2026');
  assert.equal(season.length, 272);
  const teamIds = (JSON.parse(readFileSync('data/teams.json', 'utf8')) as Row[]).map(row => row.team_id);
  for (const teamId of teamIds) {
    const weeks = new Set(
      season.filter(game => game.homeTeamId === teamId || game.awayTeamId === teamId).map(game => game.week),
    );
    assert.equal(weeks.size, 17, `${teamId} plays 17 Games`);
  }
  assert.deepEqual(
    [...new Set(season.map(game => game.week))].sort((a, b) => a - b),
    [...Array(18)].map((_, i) => i + 1),
  );
});
