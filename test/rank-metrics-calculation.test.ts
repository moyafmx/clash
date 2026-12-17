import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { scoring, teamFields } from '../src/game-stat-metrics.ts';
import { calculateRankMetrics, type RankMetricsRow, type RankTableName } from '../src/rank-metrics.ts';
import { parseTeamGameStatsRow } from '../src/rows.ts';

/** Every module specifier reachable from `entry` through relative imports, `entry`'s own included. */
function reachableImports(entry: string): Set<string> {
  const seen = new Set<string>();
  const specifiers = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const [, specifier] of source.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'([^']+)'/gms)) {
      specifiers.add(specifier);
      if (specifier.startsWith('.')) visit(join(dirname(file), specifier));
    }
  };
  visit(entry);
  return specifiers;
}

test('the Rank Metric definitions and calculation load without DuckDB', () => {
  const duckdb = [...reachableImports('src/rank-metrics.ts')].filter(specifier => specifier.startsWith('@duckdb/'));
  assert.deepEqual(duckdb, []);
});

/**
 * League A of Season TEST, four Teams (the Rank Metric DuckDB tests' League):
 *   Week 1: CLE 21–14 NE, BUF 14–10 MIA
 *   Week 2: CLE 7–10 BUF; NE and MIA on bye
 *   Week 3: NE vs MIA played, CLE vs BUF not, so Week 3 is incomplete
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
];
type Overrides = Partial<Record<string, number>>;
const ZEROS = Object.fromEntries([...teamFields, ...scoring].map(([, column]) => [column, 0]));

/** League A's Rank Metric rows: zeroed Team Game Stats apart from points and any per-Game `overrides`. */
function leagueRows(schedule: readonly ScheduledScore[], overrides: Record<string, [Overrides, Overrides]> = {}) {
  const teamGameStats = schedule
    .filter(game => game.score)
    .flatMap(game =>
      ([0, 1] as const).map(side =>
        parseTeamGameStatsRow({
          ...ZEROS,
          game_id: game.id,
          league_id: 'A',
          season_id: 'TEST',
          week: game.week,
          team_id: side ? game.away : game.home,
          opponent_team_id: side ? game.home : game.away,
          points: game.score?.[side] ?? 0,
          ...overrides[game.id]?.[side],
        }),
      ),
    );
  return calculateRankMetrics({
    leagueId: 'A',
    seasonId: 'TEST',
    scheduledGames: schedule.map(game => ({ week: game.week, homeTeamId: game.home, awayTeamId: game.away })),
    teamGameStats,
  });
}

/** `columns` of each row, after its Week and Team. */
const pick = (rows: readonly RankMetricsRow[], columns: readonly string[]) =>
  rows.map(row => Object.fromEntries(['week', 'team_id', ...columns].map(column => [column, row[column]])));

const POINTS = ['games_played', 'points_total', 'points_per_game', 'points_total_rank', 'points_per_game_rank'];
const points = (week: number, team: string, values: readonly (number | null)[]) => ({
  week,
  team_id: team,
  ...Object.fromEntries(POINTS.map((column, i) => [column, values[i]])),
});

test('Rank Metrics rank points through each complete Week, carrying a bye and sharing tied ranks', () => {
  const rows = leagueRows(SCHEDULE);
  assert.deepEqual(pick(rows.fact_team_rank_metrics, POINTS), [
    points(1, 'BUF', [1, 14, 14, 2, 2]),
    points(1, 'CLE', [1, 21, 21, 1, 1]),
    points(1, 'MIA', [1, 10, 10, 4, 4]),
    points(1, 'NE', [1, 14, 14, 2, 2]),
    points(2, 'BUF', [2, 24, 12, 2, 3]),
    points(2, 'CLE', [2, 28, 14, 1, 1]),
    points(2, 'MIA', [1, 10, 10, 4, 4]),
    points(2, 'NE', [1, 14, 14, 3, 1]),
  ]);
  // Allowed: the opponents' points, and the fewest allowed ranks first.
  assert.deepEqual(pick(rows.fact_team_rank_metrics_allowed, POINTS), [
    points(1, 'BUF', [1, 10, 10, 1, 1]),
    points(1, 'CLE', [1, 14, 14, 2, 2]),
    points(1, 'MIA', [1, 14, 14, 2, 2]),
    points(1, 'NE', [1, 21, 21, 4, 4]),
    points(2, 'BUF', [2, 17, 8.5, 2, 1]),
    points(2, 'CLE', [2, 24, 12, 4, 2]),
    points(2, 'MIA', [1, 14, 14, 1, 3]),
    points(2, 'NE', [1, 21, 21, 3, 4]),
  ]);
});

test('a Team with no Games played has no per-Game values and ties on its zero totals', () => {
  const rows = leagueRows([
    { id: 'gm0001', week: 1, home: 'CLE', away: 'NE', score: [21, 14] },
    { id: 'gm0002', week: 2, home: 'BUF', away: 'MIA', score: [14, 10] },
  ]);
  assert.deepEqual(
    pick(rows.fact_team_rank_metrics, POINTS).filter(row => row.week === 1),
    [
      points(1, 'BUF', [0, 0, null, 3, null]),
      points(1, 'CLE', [1, 21, 21, 1, 1]),
      points(1, 'MIA', [0, 0, null, 3, null]),
      points(1, 'NE', [1, 14, 14, 2, 2]),
    ],
  );
});

test('Rank Metrics sum composite sources, use gross passing yards, and rank turnovers fewest first', () => {
  const rows = leagueRows(SCHEDULE, {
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
  });
  const week1 = (table: RankTableName, columns: readonly string[]) =>
    pick(rows[table], columns).filter(row => row.week === 1);
  const composite = [
    'return_yards_total',
    'defense_touchdowns_total',
    'field_goals_attempted_total',
    'field_goals_made_total',
    'pass_yards_total',
    'two_point_conversions_made_total',
  ];
  assert.deepEqual(
    week1('fact_team_rank_metrics', composite).find(row => row.team_id === 'CLE'),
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
  const ranks = (table: RankTableName, column: string) => week1(table, [column]).map(row => [row.team_id, row[column]]);
  // Sack yards: fewest lost is best; Allowed, the most taken from opposing passers is best.
  assert.deepEqual(ranks('fact_team_rank_metrics', 'sacked_yards_total_rank'), [
    ['BUF', 1],
    ['CLE', 4],
    ['MIA', 1],
    ['NE', 1],
  ]);
  assert.deepEqual(ranks('fact_team_rank_metrics_allowed', 'sacked_yards_total_rank'), [
    ['BUF', 2],
    ['CLE', 2],
    ['MIA', 2],
    ['NE', 1],
  ]);
  // Own interceptions thrown: fewest is best. Allowed: the most forced is best.
  assert.deepEqual(ranks('fact_team_rank_metrics', 'interceptions_thrown_total_rank'), [
    ['BUF', 1],
    ['CLE', 4],
    ['MIA', 1],
    ['NE', 3],
  ]);
  assert.deepEqual(ranks('fact_team_rank_metrics_allowed', 'interceptions_thrown_total_rank'), [
    ['BUF', 3],
    ['CLE', 2],
    ['MIA', 3],
    ['NE', 1],
  ]);
});
