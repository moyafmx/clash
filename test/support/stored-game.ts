import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type DuckDBConnection, DuckDBInstance, type DuckDBValue } from '@duckdb/node-api';
import { checkStoredDatabaseStructure } from '../../src/db-validation.ts';
import type { GameIdentity } from '../../src/football-entities/shared.ts';
import type {
  Event,
  Game,
  GameState,
  Play,
  Player,
  PlayerInjury,
  PlayerSnapCount,
} from '../../src/football-entities.ts';
import type { GameRecords, GameStatsCalculator, GameStatsResult } from '../../src/game-records.ts';
import { insertGameTables } from '../../src/league-games.ts';
import { rebuildRankMetrics } from '../../src/rank-metrics.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  playerInjuryToRow,
  playerSnapCountToRow,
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
  snaps: readonly PlayerSnapCount[];
  /** The Game's Player injuries; every injury Event needs one. */
  injuries: readonly PlayerInjury[];
}

/** Open a DuckDB database for a test, then close it after `run`. Tests open DuckDB only here (npm run check:tests):
 * test files run in parallel, and DuckDB's default of one thread per core oversubscribes the CPU. */
export async function withDatabase(
  path: string,
  run: (db: DuckDBConnection, instance: DuckDBInstance) => Promise<void>,
  { readOnly = false }: { readOnly?: boolean } = {},
): Promise<void> {
  const instance = await DuckDBInstance.create(path, {
    threads: '1',
    ...(readOnly ? { access_mode: 'READ_ONLY' } : {}),
  });
  const db = await instance.connect();
  try {
    await run(db, instance);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
}

/** Open an in-memory database holding only the schema. */
export function withEmptyDatabase(run: (db: DuckDBConnection, instance: DuckDBInstance) => Promise<void>) {
  return withDatabase(':memory:', async (db, instance) => {
    await db.run(readFileSync('sql/schema.sql', 'utf8'));
    await run(db, instance);
  });
}

/** Open an in-memory database holding the schema and the real seed Teams. */
export function withTestDatabase(run: (db: DuckDBConnection, instance: DuckDBInstance) => Promise<void>) {
  return withEmptyDatabase(async (db, instance) => {
    await db.run("INSERT INTO dim_teams BY NAME SELECT * FROM read_json_auto('data/teams.json')");
    await run(db, instance);
  });
}

/** Unchecked: write one row exactly as given. Use only to prove the schema or validation rejects bad data. */
export async function insertUncheckedRow(db: DuckDBConnection, table: string, row: Record<string, DuckDBValue>) {
  await insertRow(db, 'INSERT', table, row);
}

/** Unchecked: write rows exactly as given, in one statement per column list. Tests write many rows only this way
 * (npm run check:tests): one statement per row is the slow part of a store. */
export async function insertUncheckedRows(
  db: DuckDBConnection,
  table: string,
  rows: readonly Record<string, DuckDBValue>[],
) {
  await insertRows(db, 'INSERT', table, rows);
}

async function insertRow(
  db: DuckDBConnection,
  verb: 'INSERT' | 'INSERT OR IGNORE',
  table: string,
  row: Record<string, DuckDBValue>,
) {
  await insertRows(db, verb, table, [row]);
}

async function insertRows(
  db: DuckDBConnection,
  verb: 'INSERT' | 'INSERT OR IGNORE',
  table: string,
  rows: readonly Record<string, DuckDBValue>[],
) {
  const byColumns = new Map<string, Record<string, DuckDBValue>[]>();
  for (const row of rows) {
    const columns = Object.keys(row).join(',');
    byColumns.set(columns, [...(byColumns.get(columns) ?? []), row]);
  }
  for (const [columns, group] of byColumns) {
    const placeholders = `(${columns
      .split(',')
      .map(() => '?')
      .join(',')})`;
    await db.run(
      `${verb} INTO ${table} (${columns}) VALUES ${group.map(() => placeholders).join(',')}`,
      group.flatMap(row => Object.values(row)),
    );
  }
}

async function insertGameContext(db: DuckDBConnection, game: Game) {
  await db.run('INSERT INTO dim_seasons VALUES (?) ON CONFLICT DO NOTHING', [game.seasonId]);
  await db.run('INSERT INTO dim_leagues VALUES (?, ?) ON CONFLICT DO NOTHING', [game.leagueId, game.seasonId]);
  const schedule = scheduledGameToRow(game);
  await db.run(
    'INSERT INTO dim_scheduled_games VALUES (?, ?, ?, ?, ?) ON CONFLICT (season_id, scheduled_game_id) DO NOTHING',
    [schedule.scheduled_game_id, schedule.season_id, schedule.week, schedule.home_team_id, schedule.away_team_id],
  );
}

/** Unchecked: add a Game with its Season, League and Scheduled Game, reusing any that already exist. */
export async function insertUncheckedGame(db: DuckDBConnection, game: Game) {
  await insertGameContext(db, game);
  await insertUncheckedRow(db, 'dim_games', { ...gameToRow(game) });
}

/** Checked: write a Game's records, then run the TypeScript and SQL checks over the whole database.
 * It never needs the TypeScript stats calculator, which some tests deliberately remove. */
export async function storeGame(db: DuckDBConnection, records: StorableGame) {
  await insertGameRecords(db, records);
  await checkStoredDatabaseStructure(db);
}

async function insertGameRecords(db: DuckDBConnection, records: StorableGame) {
  await insertGameContext(db, records.game);
  // Players belong to the Season, so a second League's Game reuses them.
  await insertRows(
    db,
    'INSERT OR IGNORE',
    'dim_players',
    records.players.map(p => ({ ...playerToRow(p) })),
  );
  await insertGameTables(db, {
    dim_games: [gameToRow(records.game)],
    fact_plays: records.plays.map(playToRow),
    fact_events: records.events.map(eventToRow),
    fact_game_states: records.states.map(gameStateToRow),
    fact_injury_players: records.injuries.map(playerInjuryToRow),
    fact_player_snaps: records.snaps.map(playerSnapCountToRow),
  });
}

/**
 * Unchecked: write every table of a Game exactly as given, then its Game Stats calculated by the stats SQL, as loading
 * a Game File does. The full database check can then run over it; use this to prove that check accepts or rejects.
 */
export async function insertUncheckedGameRecords(db: DuckDBConnection, records: StorableGame) {
  await insertUncheckedGame(db, records.game);
  await insertRows(
    db,
    'INSERT OR IGNORE',
    'dim_players',
    records.players.map(p => ({ ...playerToRow(p) })),
  );
  for (const [table, rows] of [
    ['fact_plays', records.plays.map(playToRow)],
    ['fact_game_states', records.states.map(gameStateToRow)],
    ['fact_events', records.events.map(eventToRow)],
    ['fact_player_snaps', records.snaps.map(playerSnapCountToRow)],
    ['fact_injury_players', records.injuries.map(playerInjuryToRow)],
  ] as const)
    await insertRows(
      db,
      'INSERT',
      table,
      rows.map(row => ({ ...row })),
    );
  await insertUncheckedGameStats(db, records.game);
}

/** Unchecked: write one stored Game's Game Stats as the stats SQL calculates them, as loading a Game File does. */
export async function insertUncheckedGameStats(db: DuckDBConnection, game: GameIdentity) {
  const { players, teams } = await calculateStoredGameStats(db);
  const own = (row: GameIdentity) => row.leagueId === game.leagueId && row.gameId === game.gameId;
  await insertGameStats(db, { players: players.filter(own), teams: teams.filter(own) });
}

/** Open a test database holding one checked Game. */
export function withStoredGame(records: StorableGame, run: (db: DuckDBConnection) => Promise<void>) {
  return withTestDatabase(async db => {
    await storeGame(db, records);
    await run(db);
  });
}

/** Unchecked: materialize Game Stats as a Game File load does, writing both summaries and then rebuilding their
 * Leagues' Rank Metrics, which the stored-database check requires once Team Game Stats exist. */
export async function insertGameStats(db: DuckDBConnection, stats: GameStatsResult) {
  await insertRows(
    db,
    'INSERT',
    'fact_player_game_stats',
    stats.players.map(row => ({ ...playerGameStatsToRow(row) })),
  );
  await insertRows(
    db,
    'INSERT',
    'fact_team_game_stats',
    stats.teams.map(row => ({ ...teamGameStatsToRow(row) })),
  );
  await rebuildRankMetrics(db, new Set(stats.teams.map(team => team.leagueId)));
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

export type RoundTripCase = GameRecords & StorableGame;

/** Prove TypeScript and SQL calculate the same stats, and that they store and read back unchanged, for every case.
 * Collect a test's cases and make one call (npm run check:tests). Each case becomes its own Game in a shared database, so the slow
 * stats SQL and database checks run once per batch rather than once per case. A failure names its case's index. */
export async function checkStatsRoundTrips(fixtures: readonly (GameRecords & StorableGame)[]) {
  // Loaded by path so this module still imports and typechecks where the calculator is removed.
  const { calculateGameStats }: { calculateGameStats: GameStatsCalculator } = await import(
    new URL('../../src/game-stats.ts', import.meta.url).href
  );
  const { checkStoredDatabase } = await import('../../src/db-validation.ts');
  const results: GameStatsResult[] = [];
  for (const batch of databaseBatches(fixtures)) {
    const games = batch.map((fixture, slot) => asBatchGame(fixture, slot));
    const expected: GameStatsResult[] = [];
    for (const game of games) expected.push(await calculateGameStats(game));
    for (const [slot, { players, teams }] of expected.entries()) {
      const label = `case ${results.length + slot}`;
      assert.deepEqual(
        JSON.parse(JSON.stringify(players.map(playerGameStatsToRow))).map(parsePlayerGameStatsRow),
        players,
        label,
      );
      assert.deepEqual(
        JSON.parse(JSON.stringify(teams.map(teamGameStatsToRow))).map(parseTeamGameStatsRow),
        teams,
        label,
      );
    }
    await withTestDatabase(async db => {
      for (const game of games) await insertGameRecords(db, game);
      await checkStoredDatabaseStructure(db);
      const calculated = await calculateStoredGameStats(db);
      for (const [slot, { players, teams }] of expected.entries()) {
        const { gameId } = games[slot].game;
        const label = `case ${results.length + slot}`;
        assert.deepEqual(
          calculated.players.filter(row => row.gameId === gameId),
          players,
          label,
        );
        assert.deepEqual(
          calculated.teams.filter(row => row.gameId === gameId),
          teams,
          label,
        );
      }
      assert.deepEqual(
        calculated.players,
        expected.flatMap(e => e.players),
      );
      assert.deepEqual(
        calculated.teams,
        expected.flatMap(e => e.teams),
      );
      await insertGameStats(db, calculated);
      const storedPlayers = (
        await db.runAndReadAll('SELECT * FROM fact_player_game_stats ORDER BY game_id, player_id')
      ).getRowObjectsJson();
      assert.deepEqual(storedPlayers.map(parsePlayerGameStatsRow), calculated.players);
      await checkStoredDatabase(db, calculateGameStats);
    });
    for (const fixture of batch) results.push(await calculateGameStats(fixture));
  }
  return results;
}

/** A Season has 18 weeks and each Team plays once a week, so a batch holds at most 18 Games.
 * A batch also never mixes two versions of one Season's Player, because stored Players are shared. */
function databaseBatches<T extends StorableGame>(fixtures: readonly T[]): T[][] {
  const batches: T[][] = [];
  let players = new Map<string, string>();
  for (const fixture of fixtures) {
    const current = batches.at(-1);
    const rows = fixture.players.map(p => [`${p.seasonId}/${p.playerId}`, JSON.stringify(playerToRow(p))] as const);
    const clashes = rows.some(([key, row]) => players.has(key) && players.get(key) !== row);
    if (!current || current.length === 18 || clashes) {
      batches.push([fixture]);
      players = new Map();
    } else current.push(fixture);
    for (const [key, row] of rows) players.set(key, row);
  }
  return batches;
}

/** The case's records as the batch's Game in `slot`: its own Game id, Scheduled Game and week. */
function asBatchGame<T extends GameRecords & StorableGame>(fixture: T, slot: number): T {
  const { gameId, scheduledGameId } = fixture.game;
  const id = `gm${String(slot + 1).padStart(4, '0')}`;
  const rename = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(rename);
    if (value instanceof Map) return new Map([...value].map(([key, field]) => [key, rename(field)]));
    if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key,
        (key === 'gameId' && field === gameId) || (key === 'scheduledGameId' && field === scheduledGameId)
          ? id
          : rename(field),
      ]),
    );
  };
  const renamed = rename(fixture) as T;
  return { ...renamed, game: { ...renamed.game, week: slot + 1 } };
}
