import type { DuckDBConnection } from '@duckdb/node-api';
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
