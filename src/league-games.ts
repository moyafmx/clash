import type { DuckDBConnection } from '@duckdb/node-api';
import type { Game } from './football-entities.ts';
import { parseGameRow, parseScheduledGameRow, scheduledGameToRow } from './rows.ts';

// DuckDB permits concurrent appends that only conflict across home and away columns.
// Serialize these writes with Game creation so every writer sees the completed schedule.
let pendingWrite = Promise.resolve();

export function withLeagueWrite<T>(write: () => Promise<T>): Promise<T> {
  const result = pendingWrite.then(write);
  pendingWrite = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

/** Load a schedule as a batch so home and away appearances are checked together. */
export function loadScheduledGames(connection: DuckDBConnection, games: readonly unknown[]): Promise<void> {
  return withLeagueWrite(async () => {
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

/** Resolve the Game at simulation start, retaining its identity on retry. */
export function getOrCreateGame(
  connection: DuckDBConnection,
  leagueId: string,
  scheduledGameId: string,
): Promise<Game> {
  return withLeagueWrite(async () => {
    async function readExisting(): Promise<Game | undefined> {
      const [row] = (
        await connection.runAndReadAll('SELECT * FROM dim_games WHERE league_id = ? AND scheduled_game_id = ?', [
          leagueId,
          scheduledGameId,
        ])
      ).getRowObjectsJson();
      return row === undefined ? undefined : parseGameRow(row);
    }

    for (let attempt = 0; ; attempt++) {
      const existing = await readExisting();
      if (existing) return existing;
      try {
        const [row] = (
          await connection.runAndReadAll(
            `INSERT INTO dim_games (game_id, league_id, season_id, scheduled_game_id, week, home_team_id, away_team_id)
           SELECT CASE WHEN next_id > 9999 THEN error('Game ID capacity exhausted')
                  ELSE 'gm' || lpad(next_id::VARCHAR, 4, '0') END,
                  l.league_id, s.season_id, s.scheduled_game_id, s.week, s.home_team_id, s.away_team_id
           FROM dim_leagues l
           JOIN dim_scheduled_games s USING (season_id)
           CROSS JOIN (SELECT coalesce(max(substring(game_id, 3)::INTEGER), 0) + 1 AS next_id FROM dim_games)
           WHERE l.league_id = ? AND s.scheduled_game_id = ?
           RETURNING *`,
            [leagueId, scheduledGameId],
          )
        ).getRowObjectsJson();
        if (row === undefined) throw new RangeError('Scheduled Game is unavailable in the selected League');
        return parseGameRow(row);
      } catch (error) {
        // A concurrent writer may have claimed either the Game ID or the League's matchup.
        if (attempt >= 4 || !(error instanceof Error) || !/duplicate key|write-write conflict/i.test(error.message))
          throw error;
      }
    }
  });
}
