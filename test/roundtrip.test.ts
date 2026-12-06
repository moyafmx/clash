import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DuckDBValue } from '@duckdb/node-api';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkOneGamePerTeamPerWeek, parseGame, parsePlayer, parseTeam, ratingKeys } from '../src/football-entities.ts';
import {
  gameToRow,
  parseGameRow,
  parsePlayerRow,
  parseScheduledGameRow,
  parseTeamRow,
  playerToRow,
  scheduledGameToRow,
  teamToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';

type Row = Record<string, unknown>;

// Loads rows, in order, into an in-memory DuckDB built from the real schema and returns each table's rows as read back.
async function throughDuckDb(tables: [table: string, rows: object[]][]): Promise<Record<string, Row[]>> {
  const instance = await DuckDBInstance.create(':memory:', { threads: '1' });
  const connection = await instance.connect();
  try {
    await connection.run(readFileSync('sql/schema.sql', 'utf8'));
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

dbTest('Team, Scheduled Game, Game, and Player survive a JSON and DuckDB round trip', async () => {
  const home = parseTeam({ teamId: 'CLE', teamCode: 'tm01', teamName: ' Browns ', region: ' Cleveland ' });
  const away = parseTeam({ teamId: 'NE', teamCode: 'tm02', teamName: 'Patriots', region: 'New England' });
  const game = parseGame({
    leagueId: 'TEST',
    scheduledGameId: 'gm0001',
    gameId: 'gm0001',
    seasonId: 'TEST',
    week: 18,
    homeTeamId: home.teamId,
    awayTeamId: away.teamId,
  });
  const player = parsePlayer({
    seasonId: 'TEST',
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
    ['dim_seasons', [{ season_id: game.seasonId }]],
    ['dim_leagues', [{ league_id: game.leagueId, season_id: game.seasonId }]],
    ['dim_scheduled_games', [scheduledGameToRow(game)]],
    ['dim_games', [gameToRow(game)]],
    ['dim_players', [playerToRow(player)]],
  ]);
  assert.deepEqual(output.dim_teams.map(parseTeamRow), [home, away]);
  assert.deepEqual(output.dim_games.map(parseGameRow), [game]);
  assert.deepEqual(output.dim_scheduled_games.map(parseScheduledGameRow).map(scheduledGameToRow), [
    scheduledGameToRow(game),
  ]);
  assert.deepEqual(output.dim_players.map(parsePlayerRow), [player]);
});

dbTest('the database rejects invalid Seasons and duplicate home or away Scheduled Games', async () => {
  const teams = ['CLE', 'NE', 'KC'].map((teamId, index) => ({
    team_id: teamId,
    team_code: `tm0${index + 1}`,
    team_name: `Team ${teamId}`,
    region: `Region ${teamId}`,
  }));
  const game = { scheduled_game_id: 'gm0001', season_id: '2026', week: 1, home_team_id: 'CLE', away_team_id: 'NE' };
  const load = (games: object[]) =>
    throughDuckDb([
      ['dim_teams', teams],
      ['dim_seasons', [{ season_id: '2026' }]],
      ['dim_scheduled_games', games],
    ]);
  for (const season_id of ['test', 'A'.repeat(21)])
    await assert.rejects(throughDuckDb([['dim_seasons', [{ season_id }]]]), /Constraint Error/);
  for (const bad of [{ season_id: 'UNKNOWN' }, { week: 0 }, { week: 19 }])
    await assert.rejects(load([{ ...game, ...bad }]), /Constraint Error/);
  await assert.rejects(load([game, { ...game, scheduled_game_id: 'gm0002', away_team_id: 'KC' }]), /Constraint Error/);
  await assert.rejects(load([game, { ...game, scheduled_game_id: 'gm0002', home_team_id: 'KC' }]), /Constraint Error/);
});

function readScheduleSeed() {
  const rows: Array<Row & { game_id: string }> = JSON.parse(readFileSync('data/games.json', 'utf8'));
  return rows.map(({ game_id, ...row }) => parseScheduledGameRow({ ...row, scheduled_game_id: game_id }));
}

dbTest('every seeded Team, Player, and Scheduled Game loads with resolved references', async () => {
  const teamRows: Row[] = JSON.parse(readFileSync('data/teams.json', 'utf8'));
  const playerRows: Row[] = JSON.parse(readFileSync('data/players.json', 'utf8'));
  // References hold the legible team ID, never a former tm-format code.
  assert.deepEqual(
    playerRows.filter(row => /^tm/.test(String(row.team_id))),
    [],
  );
  const teams = teamRows.map(parseTeamRow);
  const players = playerRows.map(row => parsePlayerRow({ ...row, season_id: '2026' }));
  const games = readScheduleSeed();
  checkOneGamePerTeamPerWeek(games);
  assert.equal(teams.length, 32);
  assert.ok(players.length > 0);
  const output = await throughDuckDb([
    ['dim_teams', teams.map(teamToRow)],
    ['dim_seasons', [{ season_id: '2026' }]],
    ['dim_players', players.map(playerToRow)],
    ['dim_scheduled_games', games.map(scheduledGameToRow)],
  ]);
  assert.equal(output.dim_teams.length, 32);
  assert.equal(output.dim_players.length, players.length);
  assert.deepEqual(output.dim_scheduled_games.map(parseScheduledGameRow), games);
});

test('the 2026 Season has 18 Weeks in which every Team plays 17 Games and has one bye', () => {
  const games = readScheduleSeed();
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
