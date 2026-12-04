import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type DuckDBConnection, DuckDBInstance, type DuckDBValue } from '@duckdb/node-api';
import { checkStoredDatabaseStructure } from '../../src/db-validation.ts';
import type { Event, Game, GameState, Play, Player } from '../../src/football-entities.ts';
import type { GameRecords, GameStatsCalculator, GameStatsResult } from '../../src/game-records.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  playerToRow,
  playToRow,
  scheduledGameToRow,
  teamGameStatsToRow,
} from '../../src/rows.ts';

/** The one test path into DuckDB: write records, check them, and read them back. */

export interface StorableGame {
  game: Game;
  players: readonly Player[];
  plays: readonly Play[];
  events: readonly Event[];
  states: readonly GameState[];
}

/** Open an in-memory database holding the schema and the real seed Teams, then close it after `run`. */
export async function withTestDatabase(
  run: (db: DuckDBConnection, instance: DuckDBInstance) => Promise<void>,
): Promise<void> {
  const instance = await DuckDBInstance.create(':memory:');
  const db = await instance.connect();
  try {
    await db.run(readFileSync('sql/schema.sql', 'utf8'));
    await db.run("INSERT INTO dim_teams BY NAME SELECT * FROM read_json_auto('data/teams.json')");
    await run(db, instance);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
}

/** Unchecked: write one row exactly as given. Use only to prove the schema or validation rejects bad data. */
export async function insertUncheckedRow(db: DuckDBConnection, table: string, row: Record<string, DuckDBValue>) {
  await insertRow(db, 'INSERT', table, row);
}

async function insertRow(
  db: DuckDBConnection,
  verb: 'INSERT' | 'INSERT OR IGNORE',
  table: string,
  row: Record<string, DuckDBValue>,
) {
  await db.run(
    `${verb} INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
      .map(() => '?')
      .join(',')})`,
    Object.values(row),
  );
}

/** Unchecked: add a Game with its Season, League and Scheduled Game, reusing any that already exist. */
export async function insertUncheckedGame(db: DuckDBConnection, game: Game) {
  await db.run('INSERT INTO dim_seasons VALUES (?) ON CONFLICT DO NOTHING', [game.seasonId]);
  await db.run('INSERT INTO dim_leagues VALUES (?, ?) ON CONFLICT DO NOTHING', [game.leagueId, game.seasonId]);
  const schedule = scheduledGameToRow(game);
  await db.run(
    'INSERT INTO dim_scheduled_games VALUES (?, ?, ?, ?, ?) ON CONFLICT (season_id, scheduled_game_id) DO NOTHING',
    [schedule.scheduled_game_id, schedule.season_id, schedule.week, schedule.home_team_id, schedule.away_team_id],
  );
  await insertUncheckedRow(db, 'dim_games', { ...gameToRow(game) });
}

/** Checked: write a Game's records, then run the TypeScript and SQL checks over the whole database.
 * It never needs the TypeScript stats calculator, which some tests deliberately remove. */
export async function storeGame(db: DuckDBConnection, records: StorableGame) {
  await insertUncheckedGame(db, records.game);
  // Players belong to the Season, so a second League's Game reuses them.
  for (const p of records.players) await insertRow(db, 'INSERT OR IGNORE', 'dim_players', { ...playerToRow(p) });
  for (const p of records.plays) await insertUncheckedRow(db, 'fact_plays', { ...playToRow(p) });
  for (const e of records.events) await insertUncheckedRow(db, 'fact_events', { ...eventToRow(e) });
  for (const s of records.states) await insertUncheckedRow(db, 'fact_game_states', { ...gameStateToRow(s) });
  await checkStoredDatabaseStructure(db);
}

/** Open a test database holding one checked Game. */
export function withStoredGame(records: StorableGame, run: (db: DuckDBConnection) => Promise<void>) {
  return withTestDatabase(async db => {
    await storeGame(db, records);
    await run(db);
  });
}

/** Calculate the stored Games' Player and Team Game Stats with the standalone SQL. */
export async function calculateStoredGameStats(db: DuckDBConnection): Promise<GameStatsResult> {
  const run = async (file: string) =>
    (await db.runAndReadAll(readFileSync(`sql/stats/${file}`, 'utf8'))).getRowObjectsJson();
  return {
    players: (await run('calculate-player-game-stats.sql')).map(parsePlayerGameStatsRow),
    teams: (await run('calculate-team-game-stats.sql')).map(parseTeamGameStatsRow),
  };
}

/** Prove TypeScript and SQL calculate the same stats, and that they store and read back unchanged. */
export async function checkStatsRoundTrip(fixture: GameRecords & StorableGame) {
  // Loaded by path so this module still imports and typechecks where the calculator is removed.
  const { calculateGameStats }: { calculateGameStats: GameStatsCalculator } = await import(
    new URL('../../src/game-stats.ts', import.meta.url).href
  );
  const { checkStoredDatabase } = await import('../../src/db-validation.ts');
  const expected = await calculateGameStats(fixture);
  await withStoredGame(fixture, async db => {
    const calculated = await calculateStoredGameStats(db);
    assert.deepEqual(calculated.players, expected.players);
    assert.deepEqual(calculated.teams, expected.teams);
    for (const row of calculated.players)
      await insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(row) });
    for (const row of calculated.teams)
      await insertUncheckedRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(row) });
    const storedPlayers = (
      await db.runAndReadAll('SELECT * FROM fact_player_game_stats ORDER BY player_id')
    ).getRowObjectsJson();
    assert.deepEqual(storedPlayers.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(
      JSON.parse(JSON.stringify(expected.players.map(playerGameStatsToRow))).map(parsePlayerGameStatsRow),
      expected.players,
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(expected.teams.map(teamGameStatsToRow))).map(parseTeamGameStatsRow),
      expected.teams,
    );
    await checkStoredDatabase(db, calculateGameStats);
  });
  return expected;
}
