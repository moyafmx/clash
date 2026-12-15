// The stored statistics catalog: every Player and Team Game Stats metric, its JSON key, its column, and its kind.
// Types, rows, and validation come from it here; scripts/generate-stat-representation.ts writes its schema columns
// and documentation, and scripts/generate-stat-calculations.ts its SQL.

/** `count` is a nonnegative integer; `yards` and `long` are signed. */
type Kind = 'count' | 'yards' | 'long';
/** Key, column, kind, and whether a Team carries the metric as the sum of its Players' totals. */
type Field = readonly [key: string, column: string, kind: Kind, team: boolean];

// Stored statistics fields. Calculation policies and reachability evidence do not select this shape.
export const fields = [
  ['passAttempts', 'pass_attempts', 'count', true],
  ['passCompletions', 'pass_completions', 'count', true],
  ['passYards', 'pass_yards', 'yards', true],
  ['passTouchdowns', 'pass_touchdowns', 'count', true],
  ['interceptionsThrown', 'interceptions_thrown', 'count', true],
  ['passLong', 'pass_long', 'long', true],
  ['sacked', 'sacked', 'count', true],
  ['sackedYards', 'sacked_yards', 'count', true],
  ['targets', 'targets', 'count', false],
  ['receptions', 'receptions', 'count', false],
  ['receivingYards', 'receiving_yards', 'yards', false],
  ['receivingTouchdowns', 'receiving_touchdowns', 'count', false],
  ['receivingLong', 'receiving_long', 'long', false],
  ['rushAttempts', 'rush_attempts', 'count', true],
  ['rushYards', 'rush_yards', 'yards', true],
  ['rushTouchdowns', 'rush_touchdowns', 'count', true],
  ['rushLong', 'rush_long', 'long', true],
  ['fumbles', 'fumbles', 'count', true],
  ['fumblesLost', 'fumbles_lost', 'count', true],
  ['passTwoPointConversions', 'pass_two_point_conversions', 'count', true],
  ['receivingTwoPointConversions', 'receiving_two_point_conversions', 'count', false],
  ['rushTwoPointConversions', 'rush_two_point_conversions', 'count', true],
  ['pickSixesThrown', 'pick_sixes_thrown', 'count', true],
  ['offensiveFumbleReturns', 'offensive_fumble_returns', 'count', true],
  ['offensiveFumbleReturnYards', 'offensive_fumble_return_yards', 'yards', true],
  ['offensiveFumbleReturnTouchdowns', 'offensive_fumble_return_touchdowns', 'count', true],
  ['passTouchdowns40Plus', 'pass_touchdowns_40_plus', 'count', true],
  ['rushTouchdowns40Plus', 'rush_touchdowns_40_plus', 'count', true],
  ['receivingTouchdowns40Plus', 'receiving_touchdowns_40_plus', 'count', false],
  ['kickReturns', 'kick_returns', 'count', true],
  ['kickReturnYards', 'kick_return_yards', 'yards', true],
  ['kickReturnTouchdowns', 'kick_return_touchdowns', 'count', true],
  ['kickReturnLong', 'kick_return_long', 'long', true],
  ['puntReturns', 'punt_returns', 'count', true],
  ['puntReturnYards', 'punt_return_yards', 'yards', true],
  ['puntReturnTouchdowns', 'punt_return_touchdowns', 'count', true],
  ['puntReturnLong', 'punt_return_long', 'long', true],
  ['interceptionReturnYards', 'interception_return_yards', 'yards', true],
  ['interceptionReturnTouchdowns', 'interception_return_touchdowns', 'count', true],
  ['interceptionReturnLong', 'interception_return_long', 'long', true],
  ['fumbleReturns', 'fumble_returns', 'count', true],
  ['fumbleReturnYards', 'fumble_return_yards', 'yards', true],
  ['fumbleReturnTouchdowns', 'fumble_return_touchdowns', 'count', true],
  ['fumbleReturnLong', 'fumble_return_long', 'long', true],
  ['fieldGoalReturns', 'field_goal_returns', 'count', true],
  ['fieldGoalReturnYards', 'field_goal_return_yards', 'yards', true],
  ['fieldGoalReturnTouchdowns', 'field_goal_return_touchdowns', 'count', true],
  ['fieldGoalReturnLong', 'field_goal_return_long', 'long', true],
  ['fgAttempts0To19', 'fg_attempts_0_19', 'count', true],
  ['fgMade0To19', 'fg_made_0_19', 'count', true],
  ['fgAttempts20To29', 'fg_attempts_20_29', 'count', true],
  ['fgMade20To29', 'fg_made_20_29', 'count', true],
  ['fgAttempts30To39', 'fg_attempts_30_39', 'count', true],
  ['fgMade30To39', 'fg_made_30_39', 'count', true],
  ['fgAttempts40To49', 'fg_attempts_40_49', 'count', true],
  ['fgMade40To49', 'fg_made_40_49', 'count', true],
  ['fgAttempts50To59', 'fg_attempts_50_59', 'count', true],
  ['fgMade50To59', 'fg_made_50_59', 'count', true],
  ['fgAttempts60Plus', 'fg_attempts_60_plus', 'count', true],
  ['fgMade60Plus', 'fg_made_60_plus', 'count', true],
  ['fgBlocked', 'fg_blocked', 'count', true],
  ['fgLong', 'fg_long', 'long', true],
  ['xpAttempts', 'xp_attempts', 'count', true],
  ['xpMade', 'xp_made', 'count', true],
  ['xpBlocked', 'xp_blocked', 'count', true],
  ['kickoffs', 'kickoffs', 'count', true],
  ['kickoffYards', 'kickoff_yards', 'yards', true],
  ['kickoffTouchbacks', 'kickoff_touchbacks', 'count', true],
  ['onsideKicks', 'onside_kicks', 'count', true],
  ['onsideKicksRecovered', 'onside_kicks_recovered', 'count', true],
  ['punts', 'punts', 'count', true],
  ['puntYards', 'punt_yards', 'yards', true],
  ['puntLong', 'punt_long', 'long', true],
  ['puntsInside20', 'punts_inside_20', 'count', true],
  ['puntTouchbacks', 'punt_touchbacks', 'count', true],
  ['puntsBlocked', 'punts_blocked', 'count', true],
  ['fairCatches', 'fair_catches', 'count', true],
  ['tacklesSolo', 'tackles_solo', 'count', true],
  ['tacklesAssisted', 'tackles_assisted', 'count', true],
  ['tacklesForLoss', 'tackles_for_loss', 'count', true],
  ['sacks', 'sacks', 'count', true],
  ['interceptions', 'interceptions', 'count', true],
  ['forcedFumbles', 'forced_fumbles', 'count', true],
  ['fumbleRecoveries', 'fumble_recoveries', 'count', true],
  ['safeties', 'safeties', 'count', true],
] as const satisfies readonly Field[];
type SharedField = Extract<(typeof fields)[number], readonly [string, string, Kind, true]>;
/** Player metrics a Team also carries, as the sum of its Players' totals. */
export const shared = fields.filter((field): field is SharedField => field[3]);
/** Team-only metrics: every accepted foul against a Team, as the NFL counts penalties. */
export const teamOnly = [
  ['penalties', 'penalties', 'count', true],
  ['penaltyYards', 'penalty_yards', 'count', true],
] as const satisfies readonly Field[];
export const situational = [
  ['firstDowns', 'first_downs', 'count', true],
  ['firstDownsRush', 'first_downs_rush', 'count', true],
  ['firstDownsPass', 'first_downs_pass', 'count', true],
  ['firstDownsPenalty', 'first_downs_penalty', 'count', true],
  ['thirdDownAttempts', 'third_down_attempts', 'count', true],
  ['thirdDownConversions', 'third_down_conversions', 'count', true],
  ['fourthDownAttempts', 'fourth_down_attempts', 'count', true],
  ['fourthDownConversions', 'fourth_down_conversions', 'count', true],
  ['twoPointAttempts', 'two_point_attempts', 'count', true],
  ['twoPointMade', 'two_point_made', 'count', true],
  ['drives', 'drives', 'count', true],
  ['driveStartYards', 'drive_start_yards', 'count', true],
  ['timeOfPossession', 'time_of_possession', 'count', true],
] as const satisfies readonly Field[];
export const derived = [
  ['netPassYards', 'net_pass_yards', 'yards', true],
  ['totalYards', 'total_yards', 'yards', true],
  ['turnovers', 'turnovers', 'count', true],
  ...situational,
] as const satisfies readonly Field[];
export const teamFields = [...shared, ...teamOnly, ...derived];

export type PlayerMetrics = Record<(typeof fields)[number][0], number>;
export type SharedTeamMetrics = Record<SharedField[0], number>;
export type TeamMetrics = Record<(typeof teamFields)[number][0], number>;
export type PlayerMetricRow = Record<(typeof fields)[number][1], number>;
export type TeamMetricRow = Record<(typeof teamFields)[number][1], number>;

const record = <K extends string, V>(entries: (readonly [K, V])[]) => Object.fromEntries(entries) as Record<K, V>;

export function emptyPlayerMetrics(): PlayerMetrics {
  return record(fields.map(([key]) => [key, 0]));
}
export function projectSharedTeamMetrics(totals: PlayerMetrics): SharedTeamMetrics {
  return record(shared.map(([key]) => [key, totals[key]]));
}
export function playerMetricsToRow(stats: PlayerMetrics): PlayerMetricRow {
  return record(fields.map(([key, column]) => [column, stats[key]]));
}
export function teamMetricsToRow(stats: TeamMetrics): TeamMetricRow {
  return record(teamFields.map(([key, column]) => [column, stats[key]]));
}
export function playerMetricsFromRow(data: Record<string, unknown>): Record<string, unknown> {
  return record(fields.map(([key, column]) => [key, data[column]]));
}
export function teamMetricsFromRow(data: Record<string, unknown>): Record<string, unknown> {
  return record(teamFields.map(([key, column]) => [key, data[column]]));
}

function parseMetrics<K extends string>(
  list: readonly (readonly [K, string, Kind, boolean])[],
  data: Record<string, unknown>,
) {
  return record(
    list.map(([key, , kind]) => {
      const value = data[key];
      const min = kind === 'count' ? 0 : -2147483648;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > 2147483647)
        throw new TypeError(`Invalid game metric: ${key}`);
      return [key, value];
    }),
  );
}
export function parsePlayerMetrics(data: Record<string, unknown>): PlayerMetrics {
  return parseMetrics(fields, data);
}
export function parseTeamMetrics(data: Record<string, unknown>): TeamMetrics {
  return parseMetrics(teamFields, data);
}
