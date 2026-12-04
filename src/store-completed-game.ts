import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api';
import type { GameId } from './football-entities.ts';
import type { GameRecords } from './game-records.ts';
import { calculateGameStats } from './game-stats.ts';
import { withLeagueWrite } from './league-games.ts';
import {
  eventToRow,
  gameStateToRow,
  parseGameRow,
  parsePlayerRow,
  playerGameStatsToRow,
  playToRow,
  teamGameStatsToRow,
} from './rows.ts';

type CompletedGame = Omit<GameRecords, 'game' | 'players' | 'isComplete'> & { gameId: GameId };

/** Commit the complete record once, leaving the allocated Game available after a failure. */
export function storeCompletedGame(
  connection: DuckDBConnection,
  { gameId, ...records }: CompletedGame,
): Promise<'stored' | 'already-stored'> {
  return withLeagueWrite(async () => {
    await connection.run('BEGIN TRANSACTION');
    try {
      const [row] = (
        await connection.runAndReadAll('SELECT * FROM dim_games WHERE game_id = ?', [gameId])
      ).getRowObjectsJson();
      if (row === undefined) throw new RangeError('Game is unavailable');
      const game = parseGameRow(row);
      const completed =
        (
          await connection.runAndReadAll('SELECT 1 FROM fact_game_states WHERE game_id = ? AND play_id = 999', [gameId])
        ).getRows().length > 0;
      if (!completed) {
        const players = (
          await connection.runAndReadAll('SELECT * FROM dim_players WHERE season_id = ? AND team_id IN (?, ?)', [
            game.seasonId,
            game.homeTeamId,
            game.awayTeamId,
          ])
        )
          .getRowObjectsJson()
          .map(parsePlayerRow);
        const stats = calculateGameStats({ ...records, game, players, isComplete: true });

        async function insert(table: string, rows: readonly Record<string, DuckDBValue>[]) {
          for (const row of rows) {
            const columns = Object.keys(row);
            await connection.run(
              `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
              Object.values(row),
            );
          }
        }

        await insert(
          'fact_plays',
          records.plays.map(play => ({ ...playToRow(play) })),
        );
        await insert(
          'fact_events',
          records.events.map(event => ({ ...eventToRow(event) })),
        );
        await insert(
          'fact_game_states',
          records.states.map(state => ({ ...gameStateToRow(state) })),
        );
        await insert(
          'fact_player_game_stats',
          stats.players.map(player => ({ ...playerGameStatsToRow(player) })),
        );
        await insert(
          'fact_team_game_stats',
          stats.teams.map(team => ({ ...teamGameStatsToRow(team) })),
        );
      }
      await connection.run('COMMIT');
      return completed ? 'already-stored' : 'stored';
    } catch (error) {
      await connection.run('ROLLBACK');
      throw error;
    }
  });
}
