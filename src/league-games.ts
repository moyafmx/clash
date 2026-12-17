import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type DuckDBConnection, listValue } from '@duckdb/node-api';
import { checkStoredDatabase, storedGamesFilter } from './db-validation.ts';
import type { LeagueId } from './football-entities.ts';
import { GAME_TABLES, type GameFile, insertGames, listGameFiles, readGameFile } from './game-files.ts';
import type { GameStatsCalculator } from './game-records.ts';
import { RANK_TABLES, rankMetricsSql } from './rank-metrics.ts';
import { parseScheduledGameRow, scheduledGameToRow } from './rows.ts';

// DuckDB permits concurrent appends that only conflict across home and away columns.
// Serialize schedule loads so every writer sees the completed schedule.
let pendingWrite = Promise.resolve();

function withScheduleWrite<T>(write: () => Promise<T>): Promise<T> {
  const result = pendingWrite.then(write);
  pendingWrite = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** Load a schedule as a batch so home and away appearances are checked together. */
export function loadScheduledGames(connection: DuckDBConnection, games: readonly unknown[]): Promise<void> {
  return withScheduleWrite(async () => {
    if (!games.length) return;
    const rows = games.map(game => scheduledGameToRow(parseScheduledGameRow(game)));
    await connection.run(
      `INSERT INTO dim_scheduled_games
     WITH incoming AS (
       SELECT * FROM unnest(?::JSON::STRUCT(scheduled_game_id VARCHAR, season_id VARCHAR, week INTEGER,
         home_team_id VARCHAR, away_team_id VARCHAR)[]) AS t(game)
     ), schedule AS (
       SELECT season_id, week, home_team_id, away_team_id FROM dim_scheduled_games
       UNION ALL
       SELECT game.season_id, game.week, game.home_team_id, game.away_team_id FROM incoming
     ), appearances AS (
       SELECT season_id, week, home_team_id AS team_id FROM schedule
       UNION ALL
       SELECT season_id, week, away_team_id AS team_id FROM schedule
     ), conflicts AS (
       SELECT season_id, week, team_id FROM appearances GROUP BY season_id, week, team_id HAVING count(*) > 1
     )
     SELECT game.scheduled_game_id, game.season_id,
       CASE WHEN EXISTS (SELECT 1 FROM dim_games g WHERE g.season_id = game.season_id)
              THEN error('Cannot add Scheduled Games after a Game has started in this Season')
            WHEN EXISTS (SELECT 1 FROM conflicts)
              THEN error('Team has more than one Scheduled Game in a Week')
            ELSE game.week END,
       game.home_team_id, game.away_team_id FROM incoming`,
      [JSON.stringify(rows)],
    );
  });
}

/** Parses every Game File under `directory`, so a malformed file fails before anything is stored. */
function readGameFiles(directory: string): GameFile[] {
  return listGameFiles(directory).map(readGameFile);
}

/** The tables holding Games that the stats SQL reads. */
const GAME_STATS_SOURCES = [
  'dim_games',
  'fact_plays',
  'fact_events',
  'fact_game_states',
  'fact_player_sideline_stats',
] as const;

/**
 * Inserts parsed Game File rows, calculates their Player and Team Game Stats, rebuilds Rank Metrics for their Leagues,
 * and checks the inserted Games with `calculate`, all in one transaction. Games already stored are left to
 * `npm run db:validate`. A failed check rolls the rows back.
 */
async function insertGameFiles(
  connection: DuckDBConnection,
  games: readonly GameFile[],
  calculate: GameStatsCalculator,
): Promise<number> {
  if (!games.length) return 0;
  await connection.run('BEGIN TRANSACTION');
  try {
    await insertGames(connection, games);
    const inserted = games.map(({ game }) => game);
    const filter = storedGamesFilter(inserted);
    // The stats SQL reads these tables by name; CTEs of the same names limit it to the inserted Games, so it never
    // calculates stats for the Games already stored.
    const scope = GAME_STATS_SOURCES.map(source => `${source} AS (SELECT * FROM main.${source} WHERE ${filter.where})`);
    for (const [table, sql] of [
      ['fact_player_game_stats', 'calculate-player-game-stats.sql'],
      ['fact_team_game_stats', 'calculate-team-game-stats.sql'],
    ]) {
      const query = readFileSync(join('sql/stats', sql), 'utf8').trim().replace(/;$/, '');
      await connection.run(
        `INSERT INTO ${table} BY NAME WITH ${scope.join(', ')} SELECT * FROM (${query})`,
        GAME_STATS_SOURCES.map(() => filter.games),
      );
    }
    await rebuildRankMetrics(connection, new Set(inserted.map(game => game.leagueId)));
    await checkStoredDatabase(connection, calculate, inserted);
    await connection.run('COMMIT');
    return games.length;
  } catch (error) {
    await connection.run('ROLLBACK');
    throw error;
  }
}

/**
 * Loads every Game File under `directory` into a database that already holds their Season, Leagues, Scheduled Games,
 * and Players, then calculates their Player and Team Game Stats with the standalone SQL. Stats are added only for the
 * Leagues loaded, so Games already stored keep theirs. The loaded Games are then checked against `calculate`, and
 * nothing is stored if the check fails. Returns the number of Games loaded.
 */
export async function loadGameFiles(
  connection: DuckDBConnection,
  directory: string,
  calculate: GameStatsCalculator,
): Promise<number> {
  return insertGameFiles(connection, readGameFiles(directory), calculate);
}

const LEAGUE_TABLES = [
  'fact_team_rank_metrics',
  'fact_team_rank_metrics_allowed',
  'fact_player_game_stats',
  'fact_team_game_stats',
  ...[...GAME_TABLES].reverse(),
];

/**
 * Replaces one League's stored Games with the Game Files under `directory`. Every file is parsed first, so a malformed
 * file leaves the stored League untouched. The loaded Games are then checked against `calculate`; a failed check
 * rolls back the new rows, but the League's old rows are already deleted. Returns the number of Games loaded.
 */
export async function replaceLeagueGames(
  connection: DuckDBConnection,
  league: { leagueId: LeagueId; seasonId: string; directory: string },
  calculate: GameStatsCalculator,
): Promise<number> {
  const games = readGameFiles(league.directory);
  const other = games.map(({ game }) => game.leagueId).find(leagueId => leagueId !== league.leagueId);
  if (other) throw new RangeError(`${league.directory} holds a Game of League ${other}, not ${league.leagueId}`);
  // DuckDB checks foreign and unique keys against rows deleted earlier in the same transaction, so each table's old
  // rows are removed in their own statement, children first, before the new rows load.
  for (const table of LEAGUE_TABLES)
    await connection.run(`DELETE FROM ${table} WHERE league_id = ?`, [league.leagueId]);
  await connection.run(
    'INSERT INTO dim_leagues SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM dim_leagues WHERE league_id = ?)',
    [league.leagueId, league.seasonId, league.leagueId],
  );
  return insertGameFiles(connection, games, calculate);
}

/** Replaces both Rank Metric tables' rows for `leagueIds` with ones calculated from their Team Game Stats. */
export async function rebuildRankMetrics(connection: DuckDBConnection, leagueIds: Iterable<string>): Promise<void> {
  const leagues = listValue([...leagueIds]);
  for (const table of RANK_TABLES) {
    await connection.run(`DELETE FROM ${table.name} WHERE league_id IN (SELECT unnest(?::VARCHAR[]))`, [leagues]);
    await connection.run(
      `INSERT INTO ${table.name} BY NAME SELECT * FROM (${rankMetricsSql(table)}) WHERE league_id IN (SELECT unnest(?::VARCHAR[]))`,
      [leagues],
    );
  }
}
