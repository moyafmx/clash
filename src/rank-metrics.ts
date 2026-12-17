// Rank Metrics: each Team's standing among its League's Teams, Week by Week, on the tracked Team Game Stats
// metrics, for its own values and for those it allowed, plus each Team's Record and Division and Conference ranks.
// See .scratch/done/rank-metrics/spec.md and .scratch/done/team-standings/spec.md.
//
// RANK_METRICS and RANK_TABLES are the one definition. scripts/generate-rank-metrics.ts writes the standalone SQL in
// sql/stats/ and the two tables in sql/schema.sql; the database reads that SQL. This module never loads DuckDB:
// league-games.ts stores the tables and db-validation.ts checks them.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { LeagueId, ScheduledGame, SeasonId, Team, TeamGameStats, TeamId } from './football-entities.ts';
import { type TeamStatColumn, teamMetricsToRow, teamPointsToRow } from './game-stat-metrics.ts';

export interface RankMetric {
  /** Column prefix in the Rank Metric tables. */
  name: string;
  /** The `fact_team_game_stats` columns summed for one Game. */
  sources: readonly TeamStatColumn[];
  /** Which Team ranks 1 on its own values; the Allowed twin ranks the other way. */
  best: 'most' | 'fewest';
}

const RETURN_KINDS = ['kick', 'punt', 'interception', 'fumble', 'field_goal'] as const;
const FIELD_GOAL_DISTANCES = ['0_19', '20_29', '30_39', '40_49', '50_59', '60_plus'] as const;
const same = (name: TeamStatColumn, best: RankMetric['best']): RankMetric => ({ name, sources: [name], best });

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
  same('pass_two_point_conversions', 'most'),
  same('rush_two_point_conversions', 'most'),
  same('pick_sixes_thrown', 'fewest'),
  same('offensive_fumble_returns', 'most'),
  same('offensive_fumble_return_yards', 'most'),
  same('offensive_fumble_return_touchdowns', 'most'),
  same('pass_touchdowns_40_plus', 'most'),
  same('rush_touchdowns_40_plus', 'most'),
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
    sources: RETURN_KINDS.map(kind => `${kind}_return_touchdowns` as const),
    best: 'most',
  },
  { name: 'two_point_conversions_made', sources: ['two_point_made'], best: 'most' },
  {
    name: 'field_goals_attempted',
    sources: FIELD_GOAL_DISTANCES.map(distance => `fg_attempts_${distance}` as const),
    best: 'most',
  },
  {
    name: 'field_goals_made',
    sources: FIELD_GOAL_DISTANCES.map(distance => `fg_made_${distance}` as const),
    best: 'most',
  },
];

/** A League's Teams: every Team in its Season's schedule. */
export const LEAGUE_TEAMS = `    SELECT league.league_id, league.season_id, team.team_id
    FROM dim_leagues AS league
    JOIN (
        SELECT season_id, home_team_id AS team_id FROM dim_scheduled_games
        UNION
        SELECT season_id, away_team_id AS team_id FROM dim_scheduled_games
    ) AS team ON team.season_id = league.season_id`;

/** The rank order that puts the best Team first. */
function order(metric: RankMetric, table: RankTable): 'DESC' | 'ASC' {
  return (metric.best === 'most') !== table.reversed ? 'DESC' : 'ASC';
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

/** Division Rank, then Conference Rank in seeding order. */
const STANDING_CTES = `standing AS (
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

/** What the Team's own table adds to the Rank Metrics: its Team Record, Division Rank, and Conference Rank. */
interface Standings {
  /** Aggregates added to each Team-Week's totals. */
  totals: string;
  /** CTEs that rank the Teams, ending in \`ranked\`. */
  ctes: string;
  /** Output columns, after \`games_played\`. */
  columns: string;
  /** Column definitions, after \`games_played\`. */
  ddl: string;
}

/** One Rank Metric table: where it lives and how it differs from its twin. */
export interface RankTable {
  name: RankTableName;
  /** The generated standalone query that calculates it. */
  query: string;
  /** The first line of the query's header comment. */
  description: string;
  /** Whose Team Game Stats row supplies each Game's metric values. */
  valuesFrom: 'own' | 'opponent';
  /** Allowed metrics rank the other way: the fewest allowed is best when the most is best for the Team. */
  reversed: boolean;
  standings: Standings | null;
}

const STANDINGS: Standings = {
  totals: `
        CAST(count(*) FILTER (WHERE game.points_for > game.points_against) AS INTEGER) AS games_won,
        CAST(count(*) FILTER (WHERE game.points_for < game.points_against) AS INTEGER) AS games_lost,
        CAST(count(*) FILTER (WHERE game.points_for = game.points_against) AS INTEGER) AS games_tied,
        CAST(coalesce(sum(game.points_against), 0) AS INTEGER) AS points_allowed,`,
  ctes: STANDING_CTES,
  columns: ' games_won, games_lost, games_tied, division_rank, conference_rank,',
  ddl: `
    games_won integer NOT NULL CHECK (games_won >= 0),
    games_lost integer NOT NULL CHECK (games_lost >= 0),
    games_tied integer NOT NULL CHECK (games_tied >= 0),
    CHECK (games_won + games_lost + games_tied = games_played),
    division_rank integer NOT NULL CHECK (division_rank BETWEEN 1 AND 4),
    conference_rank integer NOT NULL CHECK (conference_rank BETWEEN 1 AND 16),`,
};

export const RANK_TABLES: readonly RankTable[] = [
  {
    name: 'fact_team_rank_metrics',
    query: 'sql/stats/calculate-team-rank-metrics.sql',
    description: "Rank Metrics: each Team's own values",
    valuesFrom: 'own',
    reversed: false,
    standings: STANDINGS,
  },
  {
    name: 'fact_team_rank_metrics_allowed',
    query: 'sql/stats/calculate-team-rank-metrics-allowed.sql',
    description: "Allowed Rank Metrics: the values of each Team's opponents",
    valuesFrom: 'opponent',
    reversed: true,
    standings: null,
  },
];

/** The standalone SQL that calculates one Rank Metric table for every League from its Team Game Stats. */
export function rankMetricsQuery(table: RankTable): string {
  const gameValues = RANK_METRICS.map(
    metric => `        ${metric.sources.map(source => `${table.valuesFrom}.${source}`).join(' + ')} AS ${metric.name}`,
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
    `    CAST(rank() OVER (week_teams ORDER BY ${metric.name}_total ${order(metric, table)}) AS INTEGER) AS ${metric.name}_total_rank`,
    `    CASE WHEN games_played > 0 THEN CAST(rank() OVER (week_teams ORDER BY ${metric.name}_per_game ${order(metric, table)} NULLS LAST) AS INTEGER) END AS ${metric.name}_per_game_rank`,
  ]).join(',\n');
  const { standings } = table;
  return `-- Generated by scripts/generate-rank-metrics.ts from src/rank-metrics.ts. Do not edit.
-- ${table.description}, totalled over its Games through each Week and ranked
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
        CAST(count(game.team_id) AS INTEGER) AS games_played,${standings?.totals ?? ''}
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
)${standings ? `,\n${standings.ctes}` : ''}
SELECT league_id, season_id, week, team_id, games_played,${standings?.columns ?? ''}
${ranks}
FROM ${standings ? 'ranked' : 'average'}
WINDOW week_teams AS (PARTITION BY league_id, season_id, week)
ORDER BY league_id, season_id, week, team_id;
`;
}

/** The CREATE TABLE statement for one Rank Metric table. */
export function rankMetricsTable(table: RankTable): string {
  const columns = RANK_METRICS.flatMap(({ name }) => [
    `    ${name}_total integer NOT NULL,`,
    `    ${name}_per_game double CHECK ((${name}_per_game IS NULL) = (games_played = 0)),`,
    `    ${name}_total_rank integer NOT NULL CHECK (${name}_total_rank >= 1),`,
    `    ${name}_per_game_rank integer CHECK ((${name}_per_game_rank IS NULL) = (games_played = 0) AND ${name}_per_game_rank >= 1),`,
  ]);
  return `CREATE TABLE ${table.name} (
    league_id varchar(20) NOT NULL,
    season_id varchar(20) NOT NULL,
    week integer NOT NULL CHECK (week BETWEEN 1 AND 18),
    team_id varchar(3) NOT NULL REFERENCES dim_teams (team_id),
    games_played integer NOT NULL CHECK (games_played >= 0),${table.standings?.ddl ?? ''}
${columns.join('\n')}
    PRIMARY KEY (league_id, season_id, week, team_id),
    FOREIGN KEY (league_id, season_id) REFERENCES dim_leagues (league_id, season_id)
);
`;
}

/** The generated standalone query for one Rank Metric table, as a SELECT without its trailing semicolon. */
export function rankMetricsSql(table: RankTable): string {
  return readFileSync(new URL(`../${table.query}`, import.meta.url), 'utf8')
    .trim()
    .replace(/;$/, '');
}

/** One League's records the TypeScript calculation reads. */
export interface RankMetricsInput {
  leagueId: LeagueId;
  seasonId: SeasonId;
  /** Each Team's Conference and Division, for the Division and Conference ranks. */
  teams: readonly Pick<Team, 'teamId' | 'conference' | 'division'>[];
  /** The Season's schedule; its Teams are the League's Teams. */
  scheduledGames: readonly Pick<ScheduledGame, 'week' | 'homeTeamId' | 'awayTeamId'>[];
  /** The Team Game Stats of every Game the League has played. */
  teamGameStats: readonly TeamGameStats[];
}

/** One row of a Rank Metric table, by column name, with the values the SQL returns. */
export type RankMetricsRow = Record<string, string | number | null>;
export type RankTableName = 'fact_team_rank_metrics' | 'fact_team_rank_metrics_allowed';
/** A calculation of both Rank Metric tables' rows, which `db:validate` checks the stored tables against. */
export type RankMetricsCalculator = (input: RankMetricsInput) => Record<RankTableName, RankMetricsRow[]>;

/** One Team's Game, with its own and its opponent's Team Game Stats values. */
interface PlayedGame {
  week: number;
  opponentTeamId: TeamId;
  values: Record<TeamStatColumn, number>;
  opponent: Record<TeamStatColumn, number>;
}

/** One Team's Games through a Week. */
interface TeamWeek {
  teamId: TeamId;
  games: readonly PlayedGame[];
}

/** The key of one Team's Team Game Stats in one Week. */
function gameKey(week: number, teamId: string): string {
  return `${week}|${teamId}`;
}

/**
 * The TypeScript twin of the generated SQL: both Rank Metric tables' rows for every complete Week of one League,
 * ordered by Week and Team, equal to what the SQL returns for the same records.
 */
export const calculateRankMetrics: RankMetricsCalculator = input => {
  const columns = new Map(
    input.teamGameStats.map(stats => [
      gameKey(stats.week, stats.teamId),
      { ...teamMetricsToRow(stats), ...teamPointsToRow(stats) } as Record<TeamStatColumn, number>,
    ]),
  );
  const teams = [...new Set(input.scheduledGames.flatMap(game => [game.homeTeamId, game.awayTeamId]))].sort();
  const gamesByTeam = new Map<TeamId, PlayedGame[]>(teams.map(teamId => [teamId, []]));
  for (const stats of input.teamGameStats) {
    const values = columns.get(gameKey(stats.week, stats.teamId));
    const opponent = columns.get(gameKey(stats.week, stats.opponentTeamId));
    if (!values || !opponent)
      throw new RangeError(`No Team Game Stats for ${stats.opponentTeamId}, opponent of ${stats.teamId}`);
    gamesByTeam.get(stats.teamId)?.push({ week: stats.week, opponentTeamId: stats.opponentTeamId, values, opponent });
  }
  const divisions = new Map(input.teams.map(team => [team.teamId, team]));
  const result: Record<RankTableName, RankMetricsRow[]> = {
    fact_team_rank_metrics: [],
    fact_team_rank_metrics_allowed: [],
  };
  for (const week of completeWeeks(input.scheduledGames, columns)) {
    const teamWeeks: TeamWeek[] = teams.map(teamId => ({
      teamId,
      games: (gamesByTeam.get(teamId) ?? []).filter(game => game.week <= week),
    }));
    const ranks = standingRanks(input, divisions, week, teamWeeks);
    for (const table of RANK_TABLES) {
      const rows = teamWeeks.map(({ teamId, games }) => ({
        league_id: input.leagueId,
        season_id: input.seasonId,
        week,
        team_id: teamId,
        games_played: games.length,
        ...(table.standings ? { ...teamRecord(games), ...ranks.get(teamId) } : {}),
        ...metricColumns(games, table),
      }));
      for (const metric of RANK_METRICS)
        for (const suffix of ['total', 'per_game'] as const) rankColumn(rows, metric, table, suffix);
      result[table.name].push(...rows);
    }
  }
  return result;
};

/** The Weeks that, with every earlier Week, have every Scheduled Game played, in order. */
function completeWeeks(
  scheduledGames: RankMetricsInput['scheduledGames'],
  played: ReadonlyMap<string, unknown>,
): number[] {
  const weeks = [...new Set(scheduledGames.map(game => game.week))].sort((a, b) => a - b);
  const complete: number[] = [];
  for (const week of weeks) {
    const games = scheduledGames.filter(game => game.week === week);
    if (!games.every(game => played.has(gameKey(week, game.homeTeamId)) && played.has(gameKey(week, game.awayTeamId))))
      break;
    complete.push(week);
  }
  return complete;
}

/** Each metric's total and per-Game average over `games`, with both ranks left for rankColumn. */
function metricColumns(games: readonly PlayedGame[], table: RankTable): RankMetricsRow {
  const row: RankMetricsRow = {};
  for (const metric of RANK_METRICS) {
    const total = games.reduce(
      (sum, game) =>
        sum +
        metric.sources.reduce(
          (value, source) => value + (table.valuesFrom === 'own' ? game.values : game.opponent)[source],
          0,
        ),
      0,
    );
    row[`${metric.name}_total`] = total;
    row[`${metric.name}_per_game`] = games.length ? total / games.length : null;
    row[`${metric.name}_total_rank`] = null;
    row[`${metric.name}_per_game_rank`] = null;
  }
  return row;
}

/**
 * Ranks one metric's total or per-Game column across one Week's rows, as the SQL's rank() window does: tied values
 * share a rank, the next rank skips, and a null value stays unranked.
 */
function rankColumn(
  rows: readonly RankMetricsRow[],
  metric: RankMetric,
  table: RankTable,
  suffix: 'total' | 'per_game',
): void {
  const value = (row: RankMetricsRow) => row[`${metric.name}_${suffix}`] as number | null;
  const better = order(metric, table) === 'DESC' ? (a: number, b: number) => a > b : (a: number, b: number) => a < b;
  for (const row of rows) {
    const own = value(row);
    if (own === null) continue;
    row[`${metric.name}_${suffix}_rank`] =
      1 +
      rows.filter(other => {
        const theirs = value(other);
        return theirs !== null && better(theirs, own);
      }).length;
  }
}

/** Whether a Team won (1), tied (0.5), or lost (0) a Game. */
function result(game: PlayedGame): number {
  return game.values.points > game.opponent.points ? 1 : game.values.points === game.opponent.points ? 0.5 : 0;
}

/** The Team Record columns over `games`. */
function teamRecord(games: readonly PlayedGame[]): { games_won: number; games_lost: number; games_tied: number } {
  return {
    games_won: games.filter(game => result(game) === 1).length,
    games_lost: games.filter(game => result(game) === 0).length,
    games_tied: games.filter(game => result(game) === 0.5).length,
  };
}

interface Standing extends TeamWeek {
  conference: string;
  division: string;
  divisionLeader: boolean;
  /**
   * The first three Division Rank criteria, each best first: win percentage, point differential per Game, and points
   * scored per Game; null when the Team has played no Games.
   */
  tiebreakers: readonly (number | null)[];
  /** The fixed draw: lowercase hex MD5 of League, Season, Week, and Team, ascending. */
  draw: string;
}

type Ranks = { division_rank: number; conference_rank: number };

/** One Week's Division and Conference ranks by Team, as the SQL's standing CTEs calculate them. */
function standingRanks(
  input: RankMetricsInput,
  divisions: ReadonlyMap<TeamId, RankMetricsInput['teams'][number]>,
  week: number,
  teamWeeks: readonly TeamWeek[],
): Map<TeamId, Ranks> {
  const standings: Standing[] = teamWeeks.map(({ teamId, games }) => {
    const team = divisions.get(teamId);
    if (!team) throw new RangeError(`No Conference or Division for Team ${teamId}`);
    const sum = (points: (game: PlayedGame) => number) => games.reduce((total, game) => total + points(game), 0);
    const scored = sum(game => game.values.points);
    return {
      teamId,
      games,
      conference: team.conference,
      division: team.division,
      divisionLeader: false,
      tiebreakers: games.length
        ? [
            sum(result) / games.length,
            (scored - sum(game => game.opponent.points)) / games.length,
            scored / games.length,
          ]
        : [null, null, null],
      draw: createHash('md5').update(`${input.leagueId}|${input.seasonId}|${week}|${teamId}`).digest('hex'),
    };
  });
  const ranks = new Map<TeamId, Ranks>(
    teamWeeks.map(({ teamId }) => [teamId, { division_rank: 0, conference_rank: 0 }]),
  );
  // Head-to-head counts only rivals still tied within `tieGroup`, which the Conference narrows by leader status.
  const rankWithin = (
    sameGroup: (a: Standing, b: Standing) => boolean,
    tieGroup: (a: Standing, b: Standing) => boolean,
    first: (a: Standing, b: Standing) => number,
    column: keyof Ranks,
  ) => {
    const headToHead = new Map(
      standings.map(team => {
        const rivals = new Set(
          standings
            .filter(rival => rival !== team && tieGroup(rival, team) && sameTiebreakers(rival, team))
            .map(rival => rival.teamId),
        );
        const results = team.games.filter(game => rivals.has(game.opponentTeamId)).map(result);
        return [team, results.length ? results.reduce((sum, value) => sum + value, 0) / results.length : 0.5];
      }),
    );
    for (const team of standings) {
      const group = standings.filter(other => sameGroup(other, team));
      group.sort(
        (a, b) =>
          first(a, b) ||
          compareTiebreakers(a, b) ||
          (headToHead.get(b) ?? 0) - (headToHead.get(a) ?? 0) ||
          (a.draw < b.draw ? -1 : a.draw > b.draw ? 1 : 0),
      );
      const teamRanks = ranks.get(team.teamId);
      if (teamRanks) teamRanks[column] = group.indexOf(team) + 1;
    }
  };
  const sameDivision = (a: Standing, b: Standing) => a.conference === b.conference && a.division === b.division;
  rankWithin(sameDivision, sameDivision, () => 0, 'division_rank');
  for (const team of standings) team.divisionLeader = ranks.get(team.teamId)?.division_rank === 1;
  rankWithin(
    (a, b) => a.conference === b.conference,
    (a, b) => a.conference === b.conference && a.divisionLeader === b.divisionLeader,
    (a, b) => Number(b.divisionLeader) - Number(a.divisionLeader),
    'conference_rank',
  );
  return ranks;
}

/** Orders Teams by the first three Division Rank criteria, each best first with no Games played last. */
function compareTiebreakers(a: Standing, b: Standing): number {
  for (let index = 0; index < a.tiebreakers.length; index++) {
    const [ours, theirs] = [a.tiebreakers[index], b.tiebreakers[index]];
    if (ours === theirs) continue;
    if (ours === null) return 1;
    if (theirs === null) return -1;
    return theirs - ours;
  }
  return 0;
}

/** Whether two Teams are still tied after the first three Division Rank criteria. */
function sameTiebreakers(a: Standing, b: Standing): boolean {
  return a.tiebreakers.every((value, index) => value === b.tiebreakers[index]);
}
