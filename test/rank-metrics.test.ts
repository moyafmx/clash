import assert from 'node:assert/strict';
import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api';
import { checkStoredRankMetrics, rebuildRankMetrics } from '../src/rank-metrics.ts';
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

dbTest('Rank Metric tables track the 22 metrics of the spec, each total, average, and both ranks', async () => {
  await withTestDatabase(async db => {
    const metrics = [
      'points',
      'total_yards',
      'pass_yards',
      'sacked_yards',
      'rush_yards',
      'pass_attempts',
      'rush_attempts',
      'pass_touchdowns',
      'rush_touchdowns',
      'first_downs',
      'third_down_conversions',
      'interceptions_thrown',
      'fumbles_lost',
      'sacks',
      'penalties',
      'penalty_yards',
      'time_of_possession',
      'return_yards',
      'defense_touchdowns',
      'two_point_conversions_made',
      'field_goals_attempted',
      'field_goals_made',
    ];
    const identity = ['league_id', 'season_id', 'week', 'team_id', 'games_played'];
    const metricColumns = metrics.flatMap(m => [
      `${m}_total`,
      `${m}_per_game`,
      `${m}_total_rank`,
      `${m}_per_game_rank`,
    ]);
    const columnsOf = async (table: string) =>
      (
        await db.runAndReadAll(
          `SELECT column_name FROM information_schema.columns WHERE table_name = '${table}' ORDER BY ordinal_position`,
        )
      )
        .getRows()
        .map(([column]) => column);
    // The Team Record belongs to the Team's own table only.
    assert.deepEqual(await columnsOf('fact_team_rank_metrics'), [
      ...identity,
      'games_won',
      'games_lost',
      'games_tied',
      ...metricColumns,
    ]);
    assert.deepEqual(await columnsOf('fact_team_rank_metrics_allowed'), [...identity, ...metricColumns]);
  });
});

dbTest('Rank Metrics sum composite sources, use gross passing yards, and rank turnovers fewest first', async () => {
  await withTestDatabase(async db => {
    await storeLeague(db, {
      gm0001: [
        {
          kick_return_yards: 20,
          punt_return_yards: 5,
          interception_return_yards: 40,
          kick_return_touchdowns: 1,
          interception_return_touchdowns: 1,
          fg_attempts_0_19: 1,
          fg_attempts_50_plus: 2,
          fg_made_20_29: 1,
          pass_yards: 250,
          sacked_yards: 20,
          net_pass_yards: 230,
          interceptions_thrown: 2,
          two_point_made: 1,
        },
        { interceptions_thrown: 1 },
      ],
    });
    await rebuildRankMetrics(db, ['A']);
    const week1 = async (table: string, columns: string) =>
      (await rows(db, table, columns)).filter(row => row.week === 1);
    assert.deepEqual(
      (
        await week1(
          'fact_team_rank_metrics',
          'return_yards_total, defense_touchdowns_total, field_goals_attempted_total, field_goals_made_total, pass_yards_total, two_point_conversions_made_total',
        )
      ).find(row => row.team_id === 'CLE'),
      {
        week: 1,
        team_id: 'CLE',
        return_yards_total: 25,
        defense_touchdowns_total: 2,
        field_goals_attempted_total: 3,
        field_goals_made_total: 1,
        pass_yards_total: 250,
        two_point_conversions_made_total: 1,
      },
    );
    // Sack yards: fewest lost is best; Allowed, the most taken from opposing passers is best.
    assert.deepEqual(await week1('fact_team_rank_metrics', 'sacked_yards_total, sacked_yards_total_rank'), [
      { week: 1, team_id: 'BUF', sacked_yards_total: 0, sacked_yards_total_rank: 1 },
      { week: 1, team_id: 'CLE', sacked_yards_total: 20, sacked_yards_total_rank: 4 },
      { week: 1, team_id: 'MIA', sacked_yards_total: 0, sacked_yards_total_rank: 1 },
      { week: 1, team_id: 'NE', sacked_yards_total: 0, sacked_yards_total_rank: 1 },
    ]);
    assert.deepEqual(await week1('fact_team_rank_metrics_allowed', 'sacked_yards_total, sacked_yards_total_rank'), [
      { week: 1, team_id: 'BUF', sacked_yards_total: 0, sacked_yards_total_rank: 2 },
      { week: 1, team_id: 'CLE', sacked_yards_total: 0, sacked_yards_total_rank: 2 },
      { week: 1, team_id: 'MIA', sacked_yards_total: 0, sacked_yards_total_rank: 2 },
      { week: 1, team_id: 'NE', sacked_yards_total: 20, sacked_yards_total_rank: 1 },
    ]);
    // Own interceptions thrown: fewest is best. Allowed: the most forced is best.
    assert.deepEqual(await week1('fact_team_rank_metrics', 'interceptions_thrown_total_rank'), [
      { week: 1, team_id: 'BUF', interceptions_thrown_total_rank: 1 },
      { week: 1, team_id: 'CLE', interceptions_thrown_total_rank: 4 },
      { week: 1, team_id: 'MIA', interceptions_thrown_total_rank: 1 },
      { week: 1, team_id: 'NE', interceptions_thrown_total_rank: 3 },
    ]);
    assert.deepEqual(await week1('fact_team_rank_metrics_allowed', 'interceptions_thrown_total_rank'), [
      { week: 1, team_id: 'BUF', interceptions_thrown_total_rank: 3 },
      { week: 1, team_id: 'CLE', interceptions_thrown_total_rank: 2 },
      { week: 1, team_id: 'MIA', interceptions_thrown_total_rank: 3 },
      { week: 1, team_id: 'NE', interceptions_thrown_total_rank: 1 },
    ]);
  });
});

dbTest('the stored-database check recalculates Rank Metrics and rejects tampered or extra rows', async () => {
  await withTestDatabase(async db => {
    await storeLeague(db);
    await rebuildRankMetrics(db, ['A']);
    await checkStoredRankMetrics(db);
    const rejects = async (change: string, error: RegExp) => {
      await db.run('BEGIN TRANSACTION');
      try {
        await db.run(change);
        await assert.rejects(checkStoredRankMetrics(db), error, change);
      } finally {
        await db.run('ROLLBACK');
      }
    };
    await rejects(
      "UPDATE fact_team_rank_metrics SET points_total_rank = 5 WHERE week = 1 AND team_id = 'MIA'",
      /fact_team_rank_metrics: rank above the League's 4 Teams: A Week 1 MIA/,
    );
    await rejects(
      "UPDATE fact_team_rank_metrics_allowed SET rush_yards_total = 1 WHERE week = 2 AND team_id = 'CLE'",
      /fact_team_rank_metrics_allowed disagrees with its recalculation: A Week 2 CLE/,
    );
    await rejects(
      "DELETE FROM fact_team_rank_metrics WHERE week = 2 AND team_id = 'NE'",
      /fact_team_rank_metrics disagrees with its recalculation: A Week 2 NE/,
    );
    // Complete Weeks must be ranked: unranked Team Game Stats fail too.
    await rejects(
      'DELETE FROM fact_team_rank_metrics; DELETE FROM fact_team_rank_metrics_allowed',
      /fact_team_rank_metrics disagrees with its recalculation: A Week 1 BUF/,
    );
    // A League ranked in one table must be ranked in the other.
    await rejects('DELETE FROM fact_team_rank_metrics_allowed', /fact_team_rank_metrics_allowed disagrees/);
    // Week 3 is incomplete, so a row for it is extra.
    const [week2] = (
      await db.runAndReadAll("SELECT * FROM fact_team_rank_metrics WHERE week = 2 AND team_id = 'BUF'")
    ).getRowObjectsJson();
    await db.run('BEGIN TRANSACTION');
    try {
      await insertUncheckedRows(db, 'fact_team_rank_metrics', [{ ...(week2 as Record<string, DuckDBValue>), week: 3 }]);
      await assert.rejects(
        checkStoredRankMetrics(db),
        /fact_team_rank_metrics disagrees with its recalculation: A Week 3 BUF/,
      );
    } finally {
      await db.run('ROLLBACK');
    }
  });
});

dbTest('the Team Record counts wins, losses, and tied Games through each Week, carrying a bye', async () => {
  await withTestDatabase(async db => {
    // BUF and MIA tie 10–10 in Week 1.
    await storeLeague(db, { gm0002: [{ points: 10 }, { points: 10 }] });
    await rebuildRankMetrics(db, ['A']);
    assert.deepEqual(await rows(db, 'fact_team_rank_metrics', 'games_played, games_won, games_lost, games_tied'), [
      { week: 1, team_id: 'BUF', games_played: 1, games_won: 0, games_lost: 0, games_tied: 1 },
      { week: 1, team_id: 'CLE', games_played: 1, games_won: 1, games_lost: 0, games_tied: 0 },
      { week: 1, team_id: 'MIA', games_played: 1, games_won: 0, games_lost: 0, games_tied: 1 },
      { week: 1, team_id: 'NE', games_played: 1, games_won: 0, games_lost: 1, games_tied: 0 },
      { week: 2, team_id: 'BUF', games_played: 2, games_won: 1, games_lost: 0, games_tied: 1 },
      { week: 2, team_id: 'CLE', games_played: 2, games_won: 1, games_lost: 1, games_tied: 0 },
      { week: 2, team_id: 'MIA', games_played: 1, games_won: 0, games_lost: 0, games_tied: 1 },
      { week: 2, team_id: 'NE', games_played: 1, games_won: 0, games_lost: 1, games_tied: 0 },
    ]);
  });
});
