// Rank Metrics: each Team's standing among its League's Teams, Week by Week, on the tracked Team Game Stats
// metrics, for its own values and for those it allowed, plus each Team's Record and Division and Conference ranks.
// See .scratch/rank-metrics/spec.md and .scratch/team-standings/spec.md.
//
// RANK_METRICS is the one definition. scripts/generate-rank-metrics.ts turns it into the standalone SQL in
// sql/stats/ and the two tables in sql/schema.sql; the database reads that SQL.
import { readFileSync } from 'node:fs';
import { type DuckDBConnection, listValue } from '@duckdb/node-api';

export interface RankMetric {
  /** Column prefix in the Rank Metric tables. */
  name: string;
  /** The `fact_team_game_stats` columns summed for one Game. */
  sources: readonly string[];
  /** Which Team ranks 1 on its own values; the Allowed twin ranks the other way. */
  best: 'most' | 'fewest';
}

const RETURN_KINDS = ['kick', 'punt', 'interception', 'fumble', 'field_goal'];
const FIELD_GOAL_DISTANCES = ['0_19', '20_29', '30_39', '40_49', '50_plus'];
const same = (name: string, best: RankMetric['best']): RankMetric => ({ name, sources: [name], best });

export const RANK_METRICS: readonly RankMetric[] = [
  same('points', 'most'),
  same('total_yards', 'most'),
  // Gross passing yards: sack yards are not subtracted, unlike net_pass_yards.
  same('pass_yards', 'most'),
  // Yards the Team's passers lost to sacks. Net passing yards get no columns: pass_yards minus sacked_yards.
  same('sacked_yards', 'fewest'),
  same('rush_yards', 'most'),
  // Attempts rank by volume.
  same('pass_attempts', 'most'),
  same('rush_attempts', 'most'),
  same('pass_touchdowns', 'most'),
  same('rush_touchdowns', 'most'),
  same('first_downs', 'most'),
  same('third_down_conversions', 'most'),
  same('interceptions_thrown', 'fewest'),
  same('fumbles_lost', 'fewest'),
  // Sacks made by the Team's defense.
  same('sacks', 'most'),
  same('penalties', 'fewest'),
  same('penalty_yards', 'fewest'),
  same('time_of_possession', 'most'),
  { name: 'return_yards', sources: ['kick_return_yards', 'punt_return_yards'], best: 'most' },
  // Every return touchdown, special teams included: the NFL's "non-offensive touchdowns".
  {
    name: 'defense_touchdowns',
    sources: RETURN_KINDS.map(kind => `${kind}_return_touchdowns`),
    best: 'most',
  },
  { name: 'two_point_conversions_made', sources: ['two_point_made'], best: 'most' },
  {
    name: 'field_goals_attempted',
    sources: FIELD_GOAL_DISTANCES.map(distance => `fg_attempts_${distance}`),
    best: 'most',
  },
  { name: 'field_goals_made', sources: FIELD_GOAL_DISTANCES.map(distance => `fg_made_${distance}`), best: 'most' },
];

export type RankSide = 'own' | 'allowed';

export const RANK_TABLES: Record<RankSide, string> = {
  own: 'fact_team_rank_metrics',
  allowed: 'fact_team_rank_metrics_allowed',
};

export const RANK_QUERIES: Record<RankSide, string> = {
  own: 'sql/stats/calculate-team-rank-metrics.sql',
  allowed: 'sql/stats/calculate-team-rank-metrics-allowed.sql',
};

/** A League's Teams: every Team in its Season's schedule. */
const LEAGUE_TEAMS = `    SELECT league.league_id, league.season_id, team.team_id
    FROM dim_leagues AS league
    JOIN (
        SELECT season_id, home_team_id AS team_id FROM dim_scheduled_games
        UNION
        SELECT season_id, away_team_id AS team_id FROM dim_scheduled_games
    ) AS team ON team.season_id = league.season_id`;

/** The rank order that puts the best Team first. */
function order(metric: RankMetric, side: RankSide): 'DESC' | 'ASC' {
  return (metric.best === 'most') === (side === 'own') ? 'DESC' : 'ASC';
}

/** Standings steps 1–3, each best first; Teams with no Games played rank last. */
const STANDING_STEPS = ['win_percentage', 'differential_per_game', 'scored_per_game'];
const STANDING_ORDER = STANDING_STEPS.map(step => `${step} DESC NULLS LAST`).join(', ');

/**
 * Standings step 4 for one ranking group: each Team's win percentage in Games through the Week against the other
 * Teams of `group` still tied with it after steps 1–3, or .500 when it has met none of them.
 */
function headToHead(name: string, from: string, group: readonly string[]): string {
  const stillTied = ['league_id', 'season_id', 'week', ...group]
    .map(column => `rival.${column} = team.${column}`)
    .concat(STANDING_STEPS.map(step => `rival.${step} IS NOT DISTINCT FROM team.${step}`))
    .join(' AND ');
  return `${name} AS (
    SELECT team.*,
        coalesce(avg(CASE
            WHEN game.team_id IS NULL THEN NULL
            WHEN game.points_for > game.points_against THEN 1.0
            WHEN game.points_for = game.points_against THEN 0.5
            ELSE 0.0
        END), 0.5) AS head_to_head
    FROM ${from} AS team
    LEFT JOIN ${from} AS rival ON ${stillTied} AND rival.team_id <> team.team_id
    LEFT JOIN game
        ON game.league_id = team.league_id AND game.team_id = team.team_id
        AND game.opponent_team_id = rival.team_id AND game.week <= team.week
    GROUP BY ALL
)`;
}

/** The own table's standings CTEs: Division Rank, then Conference Rank in seeding order. */
const STANDINGS = `standing AS (
    SELECT average.*, team.conference, team.division,
        (games_won + games_tied / 2) / nullif(games_played, 0) AS win_percentage,
        (points_total - points_allowed) / nullif(games_played, 0) AS differential_per_game,
        points_per_game AS scored_per_game,
        md5(league_id || '|' || season_id || '|' || week || '|' || team_id) AS fixed_draw
    FROM average
    JOIN dim_teams AS team USING (team_id)
),
${headToHead('division_tie', 'standing', ['conference', 'division'])},
division_standing AS (
    SELECT *,
        CAST(row_number() OVER (
            PARTITION BY league_id, season_id, week, conference, division
            ORDER BY ${STANDING_ORDER}, head_to_head DESC, fixed_draw
        ) AS INTEGER) AS division_rank
    FROM division_tie
),
seeding AS (
    SELECT * EXCLUDE (head_to_head), division_rank = 1 AS division_leader
    FROM division_standing
),
${headToHead('conference_tie', 'seeding', ['conference', 'division_leader'])},
ranked AS (
    SELECT *,
        CAST(row_number() OVER (
            PARTITION BY league_id, season_id, week, conference
            ORDER BY division_leader DESC, ${STANDING_ORDER}, head_to_head DESC, fixed_draw
        ) AS INTEGER) AS conference_rank
    FROM conference_tie
)`;

/** The standalone SQL that calculates one Rank Metric table for every League from its Team Game Stats. */
export function rankMetricsQuery(side: RankSide): string {
  const valuesOf = side === 'own' ? 'own' : 'opponent';
  const gameValues = RANK_METRICS.map(
    metric => `        ${metric.sources.map(source => `${valuesOf}.${source}`).join(' + ')} AS ${metric.name}`,
  ).join(',\n');
  const totals = RANK_METRICS.map(
    metric => `        CAST(coalesce(sum(game.${metric.name}), 0) AS INTEGER) AS ${metric.name}_total`,
  ).join(',\n');
  const averages = RANK_METRICS.map(
    metric => `        ${metric.name}_total / nullif(games_played, 0) AS ${metric.name}_per_game`,
  ).join(',\n');
  const ranks = RANK_METRICS.flatMap(metric => [
    `    ${metric.name}_total`,
    `    ${metric.name}_per_game`,
    `    CAST(rank() OVER (week_teams ORDER BY ${metric.name}_total ${order(metric, side)}) AS INTEGER) AS ${metric.name}_total_rank`,
    `    CASE WHEN games_played > 0 THEN CAST(rank() OVER (week_teams ORDER BY ${metric.name}_per_game ${order(metric, side)} NULLS LAST) AS INTEGER) END AS ${metric.name}_per_game_rank`,
  ]).join(',\n');
  const own = side === 'own';
  const record = own
    ? `
        CAST(count(*) FILTER (WHERE game.points_for > game.points_against) AS INTEGER) AS games_won,
        CAST(count(*) FILTER (WHERE game.points_for < game.points_against) AS INTEGER) AS games_lost,
        CAST(count(*) FILTER (WHERE game.points_for = game.points_against) AS INTEGER) AS games_tied,
        CAST(coalesce(sum(game.points_against), 0) AS INTEGER) AS points_allowed,`
    : '';
  return `-- Generated by scripts/generate-rank-metrics.ts from src/rank-metrics.ts. Do not edit.
-- ${side === 'own' ? "Rank Metrics: each Team's own values" : "Allowed Rank Metrics: the values of each Team's opponents"}, totalled over its Games through each Week and ranked
-- among the League's Teams. A Week has rows once it and every earlier Week have all their Scheduled Games stored.
WITH game AS (
    SELECT own.league_id, own.week, own.team_id, own.opponent_team_id,
        own.points AS points_for, opponent.points AS points_against,
${gameValues}
    FROM fact_team_game_stats AS own
    JOIN fact_team_game_stats AS opponent
        ON opponent.league_id = own.league_id AND opponent.game_id = own.game_id AND opponent.team_id = own.opponent_team_id
),
league_team AS (
${LEAGUE_TEAMS}
),
league_week AS (
    SELECT league.league_id, league.season_id, scheduled.week,
        count(*) = count(stored.game_id) AS complete
    FROM dim_leagues AS league
    JOIN dim_scheduled_games AS scheduled ON scheduled.season_id = league.season_id
    LEFT JOIN dim_games AS stored_game
        ON stored_game.league_id = league.league_id AND stored_game.scheduled_game_id = scheduled.scheduled_game_id
    LEFT JOIN (SELECT DISTINCT league_id, game_id FROM fact_team_game_stats) AS stored
        ON stored.league_id = stored_game.league_id AND stored.game_id = stored_game.game_id
    GROUP BY league.league_id, league.season_id, scheduled.week
),
complete_week AS (
    SELECT league_id, season_id, week
    FROM (
        SELECT *, bool_and(complete) OVER (PARTITION BY league_id, season_id ORDER BY week) AS complete_so_far
        FROM league_week
    )
    WHERE complete_so_far
),
total AS (
    SELECT week.league_id, week.season_id, week.week, team.team_id,
        CAST(count(game.team_id) AS INTEGER) AS games_played,${record}
${totals}
    FROM complete_week AS week
    JOIN league_team AS team ON team.league_id = week.league_id
    LEFT JOIN game ON game.league_id = week.league_id AND game.team_id = team.team_id AND game.week <= week.week
    GROUP BY week.league_id, week.season_id, week.week, team.team_id
),
average AS (
    SELECT *,
${averages}
    FROM total
)${own ? `,\n${STANDINGS}` : ''}
SELECT league_id, season_id, week, team_id, games_played,${own ? ' games_won, games_lost, games_tied, division_rank, conference_rank,' : ''}
${ranks}
FROM ${own ? 'ranked' : 'average'}
WINDOW week_teams AS (PARTITION BY league_id, season_id, week)
ORDER BY league_id, season_id, week, team_id;
`;
}

function readQuery(side: RankSide): string {
  return readFileSync(new URL(`../${RANK_QUERIES[side]}`, import.meta.url), 'utf8')
    .trim()
    .replace(/;$/, '');
}

/** Replaces both Rank Metric tables' rows for `leagueIds` with ones calculated from their Team Game Stats. */
export async function rebuildRankMetrics(connection: DuckDBConnection, leagueIds: Iterable<string>): Promise<void> {
  const leagues = listValue([...leagueIds]);
  for (const side of ['own', 'allowed'] as const) {
    const table = RANK_TABLES[side];
    await connection.run(`DELETE FROM ${table} WHERE league_id IN (SELECT unnest(?::VARCHAR[]))`, [leagues]);
    await connection.run(
      `INSERT INTO ${table} BY NAME SELECT * FROM (${readQuery(side)}) WHERE league_id IN (SELECT unnest(?::VARCHAR[]))`,
      [leagues],
    );
  }
}

/** Each Division's and Conference's ranks in a Week must be exactly 1 to its Team count in the League. */
async function checkStandingRanks(connection: DuckDBConnection): Promise<void> {
  for (const [rank, group, label] of [
    ['division_rank', ['conference', 'division'], "Division ranks are not 1 to the Division's Team count"],
    ['conference_rank', ['conference'], "Conference ranks are not 1 to the Conference's Team count"],
  ] as const) {
    const invalid = (
      await connection.runAndReadAll(
        `SELECT ranked.league_id, ranked.season_id, ranked.week, ${group.map(column => `team.${column}`).join(', ')}
         FROM ${RANK_TABLES.own} AS ranked
         JOIN dim_teams AS team USING (team_id)
         GROUP BY ALL
         HAVING min(${rank}) <> 1 OR max(${rank}) <> count(*) OR count(DISTINCT ${rank}) <> count(*)
         ORDER BY ALL`,
      )
    ).getRows();
    if (invalid.length)
      throw new RangeError(
        `${label}: ${invalid.map(([league, season, week, ...group]) => [league, season, `Week ${week}`, ...group].join(' ')).join(', ')}`,
      );
  }
}

/**
 * Checks both Rank Metric tables: no rank above the League's Team count, Division and Conference ranks running 1 to
 * their Team count, and every row equal to its recalculation from the stored Team Game Stats, so a changed, missing, or extra row (such as one for an incomplete Week) fails.
 * Every League is recalculated, so a League whose complete Weeks have no rows fails.
 */
export async function checkStoredRankMetrics(connection: DuckDBConnection): Promise<void> {
  const ranks = RANK_METRICS.flatMap(({ name }) => [`${name}_total_rank`, `${name}_per_game_rank`]);
  const where = (row: unknown[]) => `${row[0]} Week ${row[1]} ${row[2]}`;
  for (const side of ['own', 'allowed'] as const) {
    const table = RANK_TABLES[side];
    const aboveTeams = (
      await connection.runAndReadAll(
        `WITH league_teams AS (SELECT league_id, count(*) AS teams FROM (${LEAGUE_TEAMS}) GROUP BY league_id)
         SELECT ranked.league_id, ranked.week, ranked.team_id, league_teams.teams
         FROM ${table} AS ranked
         LEFT JOIN league_teams ON league_teams.league_id = ranked.league_id
         WHERE greatest(${ranks.map(rank => `coalesce(${rank}, 0)`).join(', ')}) > coalesce(league_teams.teams, 0)
         ORDER BY ALL`,
      )
    ).getRows();
    if (aboveTeams.length)
      throw new RangeError(
        `${table}: rank above the League's ${aboveTeams[0][3]} Teams: ${aboveTeams.map(where).join(', ')}`,
      );
    if (side === 'own') await checkStandingRanks(connection);
    const expected = readQuery(side);
    const differences = (
      await connection.runAndReadAll(
        `SELECT league_id, week, team_id FROM ((${expected}) EXCEPT (SELECT * FROM ${table}))
         UNION
         SELECT league_id, week, team_id FROM ((SELECT * FROM ${table}) EXCEPT (${expected}))
         ORDER BY ALL`,
      )
    ).getRows();
    if (differences.length)
      throw new RangeError(`${table} disagrees with its recalculation: ${differences.map(where).join(', ')}`);
  }
}
