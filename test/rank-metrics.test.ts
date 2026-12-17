import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DuckDBConnection, DuckDBValue } from '@duckdb/node-api';
import { checkRankMetricsAgainstTypescript, checkStoredRankMetrics } from '../src/db-validation.ts';
import type { LeagueId } from '../src/football-entities.ts';
import { writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, simulateSeason } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { rebuildRankMetrics, replaceLeagueGames } from '../src/league-games.ts';
import { calculateRankMetrics, RANK_TABLES } from '../src/rank-metrics.ts';
import {
  parseScheduledGameRow,
  parseTeamGameStatsRow,
  parseTeamRow,
  playerToRow,
  scheduledGameToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

/**
 * League A of Season TEST, four Teams:
 *   Week 1: CLE 21–14 NE, BUF 14–10 MIA
 *   Week 2: CLE 7–10 BUF; NE and MIA on bye
 *   Week 3: NE vs MIA stored, CLE vs BUF not stored, so Week 3 is incomplete
 */
interface ScheduledScore {
  id: string;
  week: number;
  home: string;
  away: string;
  score: readonly [number, number] | null;
}

const SCHEDULE: readonly ScheduledScore[] = [
  { id: 'gm0001', week: 1, home: 'CLE', away: 'NE', score: [21, 14] },
  { id: 'gm0002', week: 1, home: 'BUF', away: 'MIA', score: [14, 10] },
  { id: 'gm0003', week: 2, home: 'CLE', away: 'BUF', score: [7, 10] },
  { id: 'gm0004', week: 3, home: 'NE', away: 'MIA', score: [3, 0] },
  { id: 'gm0005', week: 3, home: 'CLE', away: 'BUF', score: null },
] as const;

type Overrides = Partial<Record<string, number>>;

/** Stores `schedule` with zeroed Team Game Stats, apart from points and any per-Game `overrides`. */
async function storeLeague(
  db: DuckDBConnection,
  overrides: Record<string, [Overrides, Overrides]> = {},
  schedule: readonly ScheduledScore[] = SCHEDULE,
) {
  await insertUncheckedRows(db, 'dim_seasons', [{ season_id: 'TEST' }]);
  await insertUncheckedRows(db, 'dim_leagues', [{ league_id: 'A', season_id: 'TEST' }]);
  await insertUncheckedRows(
    db,
    'dim_scheduled_games',
    schedule.map(game => ({
      scheduled_game_id: game.id,
      season_id: 'TEST',
      week: game.week,
      home_team_id: game.home,
      away_team_id: game.away,
    })),
  );
  const played = schedule.filter(game => game.score);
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
      period_seconds: 900,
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

dbTest('Rank Metric tables track the 30 tracked metrics, each total, average, and both ranks', async () => {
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
      'pass_two_point_conversions',
      'rush_two_point_conversions',
      'pick_sixes_thrown',
      'offensive_fumble_returns',
      'offensive_fumble_return_yards',
      'offensive_fumble_return_touchdowns',
      'pass_touchdowns_40_plus',
      'rush_touchdowns_40_plus',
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
    // The Team Record and standings belong to the Team's own table only.
    assert.deepEqual(await columnsOf('fact_team_rank_metrics'), [
      ...identity,
      'games_won',
      'games_lost',
      'games_tied',
      'division_rank',
      'conference_rank',
      ...metricColumns,
    ]);
    assert.deepEqual(await columnsOf('fact_team_rank_metrics_allowed'), [...identity, ...metricColumns]);
  });
});

/** A Game whose stats exercise composite sources, gross passing yards, and turnovers. */
const COMPOSITE: Record<string, [Overrides, Overrides]> = {
  gm0001: [
    {
      kick_return_yards: 20,
      punt_return_yards: 5,
      interception_return_yards: 40,
      kick_return_touchdowns: 1,
      interception_return_touchdowns: 1,
      fg_attempts_0_19: 1,
      fg_attempts_50_59: 1,
      fg_attempts_60_plus: 1,
      fg_made_20_29: 1,
      pass_yards: 250,
      sacked_yards: 20,
      net_pass_yards: 230,
      interceptions_thrown: 2,
      two_point_made: 1,
    },
    { interceptions_thrown: 1 },
  ],
};

dbTest('Rank Metrics sum composite sources, use gross passing yards, and rank turnovers fewest first', async () => {
  await withTestDatabase(async db => {
    await storeLeague(db, COMPOSITE);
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
    // BUF and MIA tie 10–10 in Week 1. KC is scheduled only in Week 3, so it has no Games yet.
    await storeLeague(db, { gm0002: [{ points: 10 }, { points: 10 }] }, [
      ...SCHEDULE,
      { id: 'gm0006', week: 3, home: 'KC', away: 'DEN', score: null },
    ]);
    await rebuildRankMetrics(db, ['A']);
    assert.deepEqual(await rows(db, 'fact_team_rank_metrics', 'games_played, games_won, games_lost, games_tied'), [
      { week: 1, team_id: 'BUF', games_played: 1, games_won: 0, games_lost: 0, games_tied: 1 },
      { week: 1, team_id: 'CLE', games_played: 1, games_won: 1, games_lost: 0, games_tied: 0 },
      { week: 1, team_id: 'DEN', games_played: 0, games_won: 0, games_lost: 0, games_tied: 0 },
      { week: 1, team_id: 'KC', games_played: 0, games_won: 0, games_lost: 0, games_tied: 0 },
      { week: 1, team_id: 'MIA', games_played: 1, games_won: 0, games_lost: 0, games_tied: 1 },
      { week: 1, team_id: 'NE', games_played: 1, games_won: 0, games_lost: 1, games_tied: 0 },
      { week: 2, team_id: 'BUF', games_played: 2, games_won: 1, games_lost: 0, games_tied: 1 },
      { week: 2, team_id: 'CLE', games_played: 2, games_won: 1, games_lost: 1, games_tied: 0 },
      { week: 2, team_id: 'DEN', games_played: 0, games_won: 0, games_lost: 0, games_tied: 0 },
      { week: 2, team_id: 'KC', games_played: 0, games_won: 0, games_lost: 0, games_tied: 0 },
      { week: 2, team_id: 'MIA', games_played: 1, games_won: 0, games_lost: 0, games_tied: 1 },
      { week: 2, team_id: 'NE', games_played: 1, games_won: 0, games_lost: 1, games_tied: 0 },
    ]);
  });
});

/**
 * Two Weeks for four Divisions (scores home–away):
 *   Week 1: BUF 20–10 MIA, NE 10–19 NYJ, BAL 30–20 CIN, CLE 21–10 PIT,
 *           DAL 20–10 PHI, NYG 20–10 WSH, CHI 20–10 DET, GB 20–10 MIN
 *   Week 2: BUF 10–20 NYJ, MIA 20–10 CIN, NE 20–11 PIT, BAL 17–17 CLE,
 *           DAL 20–10 WSH, NYG 20–10 PHI, CHI 10–20 MIN, GB 10–20 DET
 */
const STANDINGS: readonly ScheduledScore[] = [
  ['BUF', 'MIA', 20, 10],
  ['NE', 'NYJ', 10, 19],
  ['BAL', 'CIN', 30, 20],
  ['CLE', 'PIT', 21, 10],
  ['DAL', 'PHI', 20, 10],
  ['NYG', 'WSH', 20, 10],
  ['CHI', 'DET', 20, 10],
  ['GB', 'MIN', 20, 10],
  ['BUF', 'NYJ', 10, 20],
  ['MIA', 'CIN', 20, 10],
  ['NE', 'PIT', 20, 11],
  ['BAL', 'CLE', 17, 17],
  ['DAL', 'WSH', 20, 10],
  ['NYG', 'PHI', 20, 10],
  ['CHI', 'MIN', 10, 20],
  ['GB', 'DET', 10, 20],
].map(([home, away, homePoints, awayPoints], index) => ({
  id: `gm${String(index + 1).padStart(4, '0')}`,
  week: index < 8 ? 1 : 2,
  home: String(home),
  away: String(away),
  score: [Number(homePoints), Number(awayPoints)] as const,
}));

/** Teams ordered by the fixed draw, which DuckDB calculates with MD5 over League, Season, Week, and Team. */
function byDraw(week: number, ...teams: string[]): string[] {
  const draw = (team: string) => createHash('md5').update(`A|TEST|${week}|${team}`).digest('hex');
  return [...teams].sort((a, b) => draw(a).localeCompare(draw(b)));
}

dbTest('Division and Conference ranks follow the ranking order down to the fixed draw', async () => {
  await withTestDatabase(async db => {
    await storeLeague(db, {}, STANDINGS);
    await rebuildRankMetrics(db, ['A']);
    const standings = async (week: number) =>
      Object.fromEntries(
        (
          await db.runAndReadAll(
            `SELECT team_id, division_rank, conference_rank FROM fact_team_rank_metrics WHERE week = ${week}`,
          )
        )
          .getRows()
          .map(([team, division, conference]) => [String(team), [Number(division), Number(conference)]]),
      );
    const week2 = await standings(2);
    // AFC EAST: NYJ is 2–0 (step 1). BUF, NE, and MIA are 1–1 with 0 differential and 15 points per Game; BUF beat
    // MIA, and NE met neither, so head-to-head gives BUF 1.000, NE .500, MIA .000 (step 4).
    // AFC NORTH: CLE and BAL are 1–0–1; CLE's differential is 5.5 per Game, BAL's 5 (step 2). CIN and PIT are 0–2
    // at -10 per Game; CIN scored 15 per Game, PIT 10.5 (step 3).
    // AFC seeding: leaders NYJ and CLE take 1 and 2; BAL (.750) leads the rest, then the AFC EAST trio as before.
    assert.deepEqual(
      ['NYJ', 'BUF', 'NE', 'MIA', 'CLE', 'BAL', 'CIN', 'PIT'].map(team => week2[team]),
      [
        [1, 1],
        [2, 4],
        [3, 5],
        [4, 6],
        [1, 2],
        [2, 3],
        [3, 7],
        [4, 8],
      ],
    );
    // NFC EAST: DAL and NYG are 2–0 at 10 per Game and never met, so the draw decides; so it does for PHI and WSH.
    const [eastLeader, eastSecond] = byDraw(2, 'DAL', 'NYG');
    const [eastThird, eastFourth] = byDraw(2, 'PHI', 'WSH');
    // NFC NORTH: all four are 1–1 at 0 and 15, each .500 head-to-head, so the draw orders the whole Division.
    const north = byDraw(2, 'CHI', 'DET', 'GB', 'MIN');
    assert.deepEqual(
      [eastLeader, eastSecond, eastThird, eastFourth, ...north].map(team => week2[team][0]),
      [1, 2, 3, 4, 1, 2, 3, 4],
    );
    // The NFC NORTH leader is 1–1, yet as a Division leader it ranks above the 2–0 NFC EAST runner-up.
    assert.equal(week2[north[0]][1], 2);
    assert.equal(week2[eastLeader][1], 1);
    assert.equal(week2[eastSecond][1], 3);
  });
});

dbTest('the stored-database check rejects a duplicated or out-of-range Division or Conference rank', async () => {
  await withTestDatabase(async db => {
    await storeLeague(db, {}, STANDINGS);
    await rebuildRankMetrics(db, ['A']);
    await checkStoredRankMetrics(db);
    for (const [change, error] of [
      [
        "UPDATE fact_team_rank_metrics SET division_rank = 1 WHERE week = 2 AND team_id = 'BUF'",
        /Division ranks are not 1 to the Division's Team count: A TEST Week 2 AFC EAST/,
      ],
      [
        "UPDATE fact_team_rank_metrics SET conference_rank = 9 WHERE week = 1 AND team_id = 'PIT'",
        /Conference ranks are not 1 to the Conference's Team count: A TEST Week 1 AFC/,
      ],
    ] as const) {
      await db.run('BEGIN TRANSACTION');
      try {
        await db.run(change);
        await assert.rejects(checkStoredRankMetrics(db), error, change);
      } finally {
        await db.run('ROLLBACK');
      }
    }
  });
});

/** League A's Rank Metric rows from the TypeScript calculation, read from the stored schedule and Team Game Stats. */
async function typescriptRows(db: DuckDBConnection) {
  const read = async (sql: string) => (await db.runAndReadAll(sql)).getRowObjectsJson();
  return calculateRankMetrics({
    leagueId: 'A',
    seasonId: 'TEST',
    teams: (await read('SELECT * FROM dim_teams')).map(parseTeamRow),
    scheduledGames: (await read("SELECT * FROM dim_scheduled_games WHERE season_id = 'TEST'")).map(
      parseScheduledGameRow,
    ),
    teamGameStats: (await read("SELECT * FROM fact_team_game_stats WHERE league_id = 'A'")).map(parseTeamGameStatsRow),
  });
}

dbTest('the TypeScript Rank Metric calculation returns the SQL rows', async () => {
  const leagues: [readonly ScheduledScore[], Record<string, [Overrides, Overrides]>][] = [
    [SCHEDULE, {}],
    [SCHEDULE, COMPOSITE],
    [
      [...SCHEDULE, { id: 'gm0006', week: 3, home: 'KC', away: 'DEN', score: null }],
      { gm0002: [{ points: 10 }, { points: 10 }] },
    ],
    [STANDINGS, {}],
  ];
  for (const [schedule, overrides] of leagues) {
    await withTestDatabase(async db => {
      await storeLeague(db, overrides, schedule);
      await rebuildRankMetrics(db, ['A']);
      const calculated = await typescriptRows(db);
      for (const { name } of RANK_TABLES) {
        const expected = (await db.runAndReadAll(`SELECT * FROM ${name} ORDER BY week, team_id`)).getRowObjectsJson();
        assert.deepEqual(calculated[name], expected, name);
      }
    });
  }
});

dbTest(
  "a simulated League's stored Rank Metrics equal the TypeScript calculation, which catches a changed row",
  async () => {
    // Seed 1 plays Weeks 1 and 2 of the real schedule; Week 3 stays unplayed, so it has no rows.
    const data = loadSeasonData();
    const league = 'SIM1' as LeagueId;
    const games = simulateSeason({
      data: { ...data, scheduledGames: data.scheduledGames.filter(game => game.week <= 2) },
      seed: 1,
      settings: { leagueId: league },
    });
    const directory = mkdtempSync(join(tmpdir(), 'clash-rank-'));
    try {
      for (const { records } of games) writeGameFile(directory, records);
      await withTestDatabase(async db => {
        await db.run('INSERT INTO dim_seasons VALUES (?)', [data.seasonId]);
        await insertUncheckedRows(
          db,
          'dim_scheduled_games',
          data.scheduledGames.map(game => ({ ...scheduledGameToRow(game) })),
        );
        await insertUncheckedRows(
          db,
          'dim_players',
          data.players.map(player => ({ ...playerToRow(player) })),
        );
        await replaceLeagueGames(db, { leagueId: league, seasonId: data.seasonId, directory }, calculateGameStats);
        for (const { name } of RANK_TABLES) {
          const weeks = await db.runAndReadAll(`SELECT DISTINCT week FROM ${name} ORDER BY week`);
          assert.deepEqual(weeks.getRows(), [[1], [2]], name);
        }
        await checkStoredRankMetrics(db);
        await db.run(
          "UPDATE fact_team_rank_metrics_allowed SET points_total = points_total + 1 WHERE week = 2 AND team_id = 'BUF'",
        );
        await assert.rejects(
          checkRankMetricsAgainstTypescript(db),
          /fact_team_rank_metrics_allowed disagrees with the TypeScript calculation: SIM1 Week 2 BUF/,
        );
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
