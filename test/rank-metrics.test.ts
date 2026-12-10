import assert from 'node:assert/strict';
import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api';
import { rebuildRankMetrics } from '../src/rank-metrics.ts';
import { dbTest } from './support/db-test.ts';
import { insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

/**
 * League A of Season TEST, four Teams:
 *   Week 1: CLE 21–14 NE, BUF 14–10 MIA
 *   Week 2: CLE 7–10 BUF; NE and MIA on bye
 *   Week 3: NE vs MIA stored, CLE vs BUF not stored, so Week 3 is incomplete
 */
const SCHEDULE = [
  { id: 'gm0001', week: 1, home: 'CLE', away: 'NE', score: [21, 14] },
  { id: 'gm0002', week: 1, home: 'BUF', away: 'MIA', score: [14, 10] },
  { id: 'gm0003', week: 2, home: 'CLE', away: 'BUF', score: [7, 10] },
  { id: 'gm0004', week: 3, home: 'NE', away: 'MIA', score: [3, 0] },
  { id: 'gm0005', week: 3, home: 'CLE', away: 'BUF', score: null },
] as const;

type Overrides = Partial<Record<string, number>>;

/** Stores the schedule above with zeroed Team Game Stats, apart from points and any per-Game `overrides`. */
async function storeLeague(db: DuckDBConnection, overrides: Record<string, [Overrides, Overrides]> = {}) {
  await insertUncheckedRows(db, 'dim_seasons', [{ season_id: 'TEST' }]);
  await insertUncheckedRows(db, 'dim_leagues', [{ league_id: 'A', season_id: 'TEST' }]);
  await insertUncheckedRows(
    db,
    'dim_scheduled_games',
    SCHEDULE.map(game => ({
      scheduled_game_id: game.id,
      season_id: 'TEST',
      week: game.week,
      home_team_id: game.home,
      away_team_id: game.away,
    })),
  );
  const played = SCHEDULE.filter(game => game.score);
  await insertUncheckedRows(
    db,
    'dim_games',
    played.map(game => ({
      game_id: game.id,
      league_id: 'A',
      season_id: 'TEST',
      scheduled_game_id: game.id,
      week: game.week,
      home_team_id: game.home,
      away_team_id: game.away,
    })),
  );
  const columns = (
    await db.runAndReadAll(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'fact_team_game_stats' AND data_type = 'INTEGER' AND column_name <> 'week'",
    )
  ).getRows();
  const zeros = Object.fromEntries(columns.map(([column]) => [String(column), 0]));
  await insertUncheckedRows(
    db,
    'fact_team_game_stats',
    played.flatMap(game =>
      ([0, 1] as const).map(side => {
        const row: Record<string, DuckDBValue> = {
          ...zeros,
          game_id: game.id,
          league_id: 'A',
          season_id: 'TEST',
          team_id: side ? game.away : game.home,
          week: game.week,
          opponent_team_id: side ? game.home : game.away,
          points: game.score?.[side] ?? 0,
        };
        for (const [column, value] of Object.entries(overrides[game.id]?.[side] ?? {})) row[column] = value ?? 0;
        return row;
      }),
    ),
  );
}

async function rows(db: DuckDBConnection, table: string, columns: string) {
  return (
    await db.runAndReadAll(`SELECT week, team_id, ${columns} FROM ${table} ORDER BY week, team_id`)
  ).getRowObjectsJson();
}

dbTest('Rank Metrics rank points through each complete Week, carrying a bye and sharing tied ranks', async () => {
  await withTestDatabase(async db => {
    await storeLeague(db);
    await rebuildRankMetrics(db, ['A']);
    const columns = 'games_played, points_total, points_per_game, points_total_rank, points_per_game_rank';
    assert.deepEqual(await rows(db, 'fact_team_rank_metrics', columns), [
      {
        week: 1,
        team_id: 'BUF',
        games_played: 1,
        points_total: 14,
        points_per_game: 14,
        points_total_rank: 2,
        points_per_game_rank: 2,
      },
      {
        week: 1,
        team_id: 'CLE',
        games_played: 1,
        points_total: 21,
        points_per_game: 21,
        points_total_rank: 1,
        points_per_game_rank: 1,
      },
      {
        week: 1,
        team_id: 'MIA',
        games_played: 1,
        points_total: 10,
        points_per_game: 10,
        points_total_rank: 4,
        points_per_game_rank: 4,
      },
      {
        week: 1,
        team_id: 'NE',
        games_played: 1,
        points_total: 14,
        points_per_game: 14,
        points_total_rank: 2,
        points_per_game_rank: 2,
      },
      {
        week: 2,
        team_id: 'BUF',
        games_played: 2,
        points_total: 24,
        points_per_game: 12,
        points_total_rank: 2,
        points_per_game_rank: 3,
      },
      {
        week: 2,
        team_id: 'CLE',
        games_played: 2,
        points_total: 28,
        points_per_game: 14,
        points_total_rank: 1,
        points_per_game_rank: 1,
      },
      {
        week: 2,
        team_id: 'MIA',
        games_played: 1,
        points_total: 10,
        points_per_game: 10,
        points_total_rank: 4,
        points_per_game_rank: 4,
      },
      {
        week: 2,
        team_id: 'NE',
        games_played: 1,
        points_total: 14,
        points_per_game: 14,
        points_total_rank: 3,
        points_per_game_rank: 1,
      },
    ]);
    // Allowed: the opponents' points, and the fewest allowed ranks first.
    assert.deepEqual(await rows(db, 'fact_team_rank_metrics_allowed', columns), [
      {
        week: 1,
        team_id: 'BUF',
        games_played: 1,
        points_total: 10,
        points_per_game: 10,
        points_total_rank: 1,
        points_per_game_rank: 1,
      },
      {
        week: 1,
        team_id: 'CLE',
        games_played: 1,
        points_total: 14,
        points_per_game: 14,
        points_total_rank: 2,
        points_per_game_rank: 2,
      },
      {
        week: 1,
        team_id: 'MIA',
        games_played: 1,
        points_total: 14,
        points_per_game: 14,
        points_total_rank: 2,
        points_per_game_rank: 2,
      },
      {
        week: 1,
        team_id: 'NE',
        games_played: 1,
        points_total: 21,
        points_per_game: 21,
        points_total_rank: 4,
        points_per_game_rank: 4,
      },
      {
        week: 2,
        team_id: 'BUF',
        games_played: 2,
        points_total: 17,
        points_per_game: 8.5,
        points_total_rank: 2,
        points_per_game_rank: 1,
      },
      {
        week: 2,
        team_id: 'CLE',
        games_played: 2,
        points_total: 24,
        points_per_game: 12,
        points_total_rank: 4,
        points_per_game_rank: 2,
      },
      {
        week: 2,
        team_id: 'MIA',
        games_played: 1,
        points_total: 14,
        points_per_game: 14,
        points_total_rank: 1,
        points_per_game_rank: 3,
      },
      {
        week: 2,
        team_id: 'NE',
        games_played: 1,
        points_total: 21,
        points_per_game: 21,
        points_total_rank: 3,
        points_per_game_rank: 4,
      },
    ]);
  });
});
