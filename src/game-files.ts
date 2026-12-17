// Game Files: one Game's records, and the tables that store them. A Game File holds the same snake_case rows as the
// database tables, so the JSON, TypeScript, and DuckDB representations stay one path.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { DuckDBConnection, DuckDBListValue } from '@duckdb/node-api';
import type { Player } from './football-entities.ts';
import { type GameRecords, gameRecords } from './game-records.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayerInjuryRow,
  parsePlayerSidelineStatsRow,
  parsePlayRow,
  playerInjuryToRow,
  playerSidelineStatsToRow,
  playToRow,
} from './rows.ts';

const GAME_FILE_SUFFIX = '.game.json';

/** One Game's stored records: what a Game File holds and what the database stores for the Game. */
export type GameFile = Pick<GameRecords, 'game' | 'plays' | 'events' | 'states' | 'sidelineStats' | 'injuries'>;
type RecordLists = Omit<GameFile, 'game'>;

interface RecordTable<K extends keyof RecordLists> {
  readonly key: K;
  /** The record list's key in the Game File JSON. */
  readonly file: string;
  readonly table: string;
  readonly toRow: (record: RecordLists[K][number]) => object;
  readonly parse: (row: unknown) => RecordLists[K][number];
}

const recordTable = <K extends keyof RecordLists>(table: RecordTable<K>) => table;

/** Each record list of a Game and its table, parents first; Game File keys follow this order. */
const RECORD_TABLES = [
  recordTable({ key: 'plays', file: 'plays', table: 'fact_plays', toRow: playToRow, parse: parsePlayRow }),
  recordTable({ key: 'events', file: 'events', table: 'fact_events', toRow: eventToRow, parse: parseEventRow }),
  recordTable({
    key: 'states',
    file: 'gameStates',
    table: 'fact_game_states',
    toRow: gameStateToRow,
    parse: parseGameStateRow,
  }),
  recordTable({
    key: 'sidelineStats',
    file: 'sidelineStats',
    table: 'fact_player_sideline_stats',
    toRow: playerSidelineStatsToRow,
    parse: parsePlayerSidelineStatsRow,
  }),
  recordTable({
    key: 'injuries',
    file: 'injuries',
    table: 'fact_injury_players',
    toRow: playerInjuryToRow,
    parse: parsePlayerInjuryRow,
  }),
] as const;

/** The tables holding a Game's records, parents first. */
export const GAME_TABLES = ['dim_games', ...RECORD_TABLES.map(({ table }) => table)] as const;

type AnyRecordTable = (typeof RECORD_TABLES)[number];
// TypeScript cannot relate each table's key to its own row functions, so the record lists are handled loosely here.
const rowsOf = (table: AnyRecordTable, records: GameFile): object[] =>
  (records[table.key] as readonly never[]).map(table.toRow as (record: never) => object);

function parseGame(game: unknown, lists: (table: AnyRecordTable) => readonly unknown[]): GameFile {
  const records = Object.fromEntries(
    RECORD_TABLES.map(table => [table.key, lists(table).map(table.parse as (row: unknown) => unknown)]),
  );
  return { game: parseGameRow(game), ...(records as unknown as RecordLists) };
}

function list(file: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${file}: expected an array`);
  return value;
}

/** Every Game File under `directory`, in any subfolder, in path order. */
export function listGameFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(GAME_FILE_SUFFIX))
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
}

export function readGameFile(file: string): GameFile {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof data !== 'object' || data === null) throw new TypeError(`${file}: expected a Game File object`);
  return parseGame(data.game, table => list(file, data[table.file]));
}

/** Writes `<directory>/<gameId>.game.json`, with `source` describing where the records came from. */
export function writeGameFile(directory: string, records: GameFile, options: { source?: string } = {}): string {
  const file = join(directory, `${records.game.gameId}${GAME_FILE_SUFFIX}`);
  mkdirSync(dirname(file), { recursive: true });
  const rows = {
    ...(options.source !== undefined && { source: options.source }),
    game: gameToRow(records.game),
    ...Object.fromEntries(RECORD_TABLES.map(table => [table.file, rowsOf(table, records)])),
  };
  writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`);
  return file;
}

/** A Game File's records for validation and stats, with the Players of its Teams in its Season. */
export function gameFileRecords(file: GameFile, players: readonly Player[]): GameRecords {
  const { game } = file;
  return gameRecords({
    ...file,
    players: players.filter(
      player =>
        player.seasonId === game.seasonId && (player.teamId === game.homeTeamId || player.teamId === game.awayTeamId),
    ),
  });
}

/** Inserts Games' records, parents first, through DuckDB's JSON reader. Stats are not calculated. */
export async function insertGames(connection: DuckDBConnection, games: readonly GameFile[]): Promise<void> {
  const tables: [string, object[]][] = [
    ['dim_games', games.map(({ game }) => gameToRow(game))],
    ...RECORD_TABLES.map((table): [string, object[]] => [table.table, games.flatMap(game => rowsOf(table, game))]),
  ];
  const staging = mkdtempSync(join(tmpdir(), 'clash-games-'));
  try {
    for (const [table, rows] of tables) {
      if (!rows.length) continue;
      const file = join(staging, `${table}.json`);
      writeFileSync(file, rows.map(row => JSON.stringify(row)).join('\n'));
      await connection.run(
        `INSERT INTO ${table} BY NAME SELECT * FROM read_json_auto(?, format = 'newline_delimited', sample_size = -1)`,
        [file],
      );
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

/** The stored Games' records, all of them or those matching `scope`, in stored order. */
export async function readGames(
  connection: DuckDBConnection,
  scope?: { where: string; games: DuckDBListValue },
): Promise<GameFile[]> {
  const read = async (table: string) => {
    const sql = scope ? `SELECT * FROM ${table} WHERE ${scope.where}` : `SELECT * FROM ${table}`;
    return (await connection.runAndReadAll(sql, scope ? [scope.games] : [])).getRowObjectsJson();
  };
  const key = (row: Record<string, unknown>) => `${row.league_id}/${row.season_id}/${row.game_id}`;
  const byGame = new Map<AnyRecordTable, Map<string, unknown[]>>();
  for (const table of RECORD_TABLES) {
    const groups = new Map<string, unknown[]>();
    for (const row of await read(table.table)) {
      const group = groups.get(key(row));
      if (group) group.push(row);
      else groups.set(key(row), [row]);
    }
    byGame.set(table, groups);
  }
  return (await read('dim_games')).map(game => parseGame(game, table => byGame.get(table)?.get(key(game)) ?? []));
}
