// The stored statistics catalog: every Player and Team Game Stats metric, its JSON key, its column, its kind, its
// family, and for a long metric the yards metric it tracks; Team points and Player Sideline Stats too.
// Types, rows, validation, and the long pairing Game Stats use come from it here; scripts/generate-stat-representation.ts writes its schema columns
// and documentation, and scripts/generate-stat-calculations.ts its SQL.

/** `count` is a nonnegative integer; `yards` and `long` are signed. */
type Kind = 'count' | 'yards' | 'long';
/**
 * The stat family whose calculation and tests cover a metric: a Player credit family (offense, returns, kicking,
 * defense, penalties), a Team calculation (advancement, possession, scoring, derived), or Sideline Stats.
 */
export type Family =
  | 'offense'
  | 'returns'
  | 'kicking'
  | 'defense'
  | 'penalties'
  | 'advancement'
  | 'possession'
  | 'scoring'
  | 'derived'
  | 'sideline';
/**
 * Key, column, kind, whether a Team carries the metric as the sum of its Players' totals, and its family. A `long`
 * metric also names the `yards` metric whose single-action total it keeps, or null when its credits are the longest
 * distances themselves.
 */
type Field =
  | readonly [key: string, column: string, kind: Exclude<Kind, 'long'>, team: boolean, family: Family]
  | readonly [key: string, column: string, kind: 'long', team: boolean, family: Family, longOf: string | null];

// Stored statistics fields. Calculation policies and reachability evidence do not select this shape.
export const fields = [
  ['passAttempts', 'pass_attempts', 'count', true, 'offense'],
  ['passCompletions', 'pass_completions', 'count', true, 'offense'],
  ['passYards', 'pass_yards', 'yards', true, 'offense'],
  ['passTouchdowns', 'pass_touchdowns', 'count', true, 'offense'],
  ['interceptionsThrown', 'interceptions_thrown', 'count', true, 'offense'],
  ['passLong', 'pass_long', 'long', true, 'offense', 'passYards'],
  ['sacked', 'sacked', 'count', true, 'offense'],
  ['sackedYards', 'sacked_yards', 'count', true, 'offense'],
  ['targets', 'targets', 'count', false, 'offense'],
  ['receptions', 'receptions', 'count', false, 'offense'],
  ['receivingYards', 'receiving_yards', 'yards', false, 'offense'],
  ['receivingTouchdowns', 'receiving_touchdowns', 'count', false, 'offense'],
  ['receivingLong', 'receiving_long', 'long', false, 'offense', 'receivingYards'],
  ['rushAttempts', 'rush_attempts', 'count', true, 'offense'],
  ['rushYards', 'rush_yards', 'yards', true, 'offense'],
  ['rushTouchdowns', 'rush_touchdowns', 'count', true, 'offense'],
  ['rushLong', 'rush_long', 'long', true, 'offense', 'rushYards'],
  ['fumbles', 'fumbles', 'count', true, 'offense'],
  ['fumblesLost', 'fumbles_lost', 'count', true, 'offense'],
  ['passTwoPointConversions', 'pass_two_point_conversions', 'count', true, 'offense'],
  ['receivingTwoPointConversions', 'receiving_two_point_conversions', 'count', false, 'offense'],
  ['rushTwoPointConversions', 'rush_two_point_conversions', 'count', true, 'offense'],
  ['pickSixesThrown', 'pick_sixes_thrown', 'count', true, 'offense'],
  ['offensiveFumbleReturns', 'offensive_fumble_returns', 'count', true, 'offense'],
  ['offensiveFumbleReturnYards', 'offensive_fumble_return_yards', 'yards', true, 'offense'],
  ['offensiveFumbleReturnTouchdowns', 'offensive_fumble_return_touchdowns', 'count', true, 'offense'],
  ['passTouchdowns40Plus', 'pass_touchdowns_40_plus', 'count', true, 'offense'],
  ['rushTouchdowns40Plus', 'rush_touchdowns_40_plus', 'count', true, 'offense'],
  ['receivingTouchdowns40Plus', 'receiving_touchdowns_40_plus', 'count', false, 'offense'],
  ['kickReturns', 'kick_returns', 'count', true, 'returns'],
  ['kickReturnYards', 'kick_return_yards', 'yards', true, 'returns'],
  ['kickReturnTouchdowns', 'kick_return_touchdowns', 'count', true, 'returns'],
  ['kickReturnLong', 'kick_return_long', 'long', true, 'returns', 'kickReturnYards'],
  ['puntReturns', 'punt_returns', 'count', true, 'returns'],
  ['puntReturnYards', 'punt_return_yards', 'yards', true, 'returns'],
  ['puntReturnTouchdowns', 'punt_return_touchdowns', 'count', true, 'returns'],
  ['puntReturnLong', 'punt_return_long', 'long', true, 'returns', 'puntReturnYards'],
  ['interceptionReturnYards', 'interception_return_yards', 'yards', true, 'returns'],
  ['interceptionReturnTouchdowns', 'interception_return_touchdowns', 'count', true, 'returns'],
  ['interceptionReturnLong', 'interception_return_long', 'long', true, 'returns', 'interceptionReturnYards'],
  ['fumbleReturns', 'fumble_returns', 'count', true, 'returns'],
  ['fumbleReturnYards', 'fumble_return_yards', 'yards', true, 'returns'],
  ['fumbleReturnTouchdowns', 'fumble_return_touchdowns', 'count', true, 'returns'],
  ['fumbleReturnLong', 'fumble_return_long', 'long', true, 'returns', 'fumbleReturnYards'],
  ['fieldGoalReturns', 'field_goal_returns', 'count', true, 'returns'],
  ['fieldGoalReturnYards', 'field_goal_return_yards', 'yards', true, 'returns'],
  ['fieldGoalReturnTouchdowns', 'field_goal_return_touchdowns', 'count', true, 'returns'],
  ['fieldGoalReturnLong', 'field_goal_return_long', 'long', true, 'returns', 'fieldGoalReturnYards'],
  ['fgAttempts0To19', 'fg_attempts_0_19', 'count', true, 'kicking'],
  ['fgMade0To19', 'fg_made_0_19', 'count', true, 'kicking'],
  ['fgAttempts20To29', 'fg_attempts_20_29', 'count', true, 'kicking'],
  ['fgMade20To29', 'fg_made_20_29', 'count', true, 'kicking'],
  ['fgAttempts30To39', 'fg_attempts_30_39', 'count', true, 'kicking'],
  ['fgMade30To39', 'fg_made_30_39', 'count', true, 'kicking'],
  ['fgAttempts40To49', 'fg_attempts_40_49', 'count', true, 'kicking'],
  ['fgMade40To49', 'fg_made_40_49', 'count', true, 'kicking'],
  ['fgAttempts50To59', 'fg_attempts_50_59', 'count', true, 'kicking'],
  ['fgMade50To59', 'fg_made_50_59', 'count', true, 'kicking'],
  ['fgAttempts60Plus', 'fg_attempts_60_plus', 'count', true, 'kicking'],
  ['fgMade60Plus', 'fg_made_60_plus', 'count', true, 'kicking'],
  ['fgBlocked', 'fg_blocked', 'count', true, 'kicking'],
  ['fgLong', 'fg_long', 'long', true, 'kicking', null],
  ['xpAttempts', 'xp_attempts', 'count', true, 'kicking'],
  ['xpMade', 'xp_made', 'count', true, 'kicking'],
  ['xpBlocked', 'xp_blocked', 'count', true, 'kicking'],
  ['kickoffs', 'kickoffs', 'count', true, 'kicking'],
  ['kickoffYards', 'kickoff_yards', 'yards', true, 'kicking'],
  ['kickoffTouchbacks', 'kickoff_touchbacks', 'count', true, 'kicking'],
  ['onsideKicks', 'onside_kicks', 'count', true, 'kicking'],
  ['onsideKicksRecovered', 'onside_kicks_recovered', 'count', true, 'kicking'],
  ['punts', 'punts', 'count', true, 'kicking'],
  ['puntYards', 'punt_yards', 'yards', true, 'kicking'],
  ['puntLong', 'punt_long', 'long', true, 'kicking', 'puntYards'],
  ['puntsInside20', 'punts_inside_20', 'count', true, 'kicking'],
  ['puntTouchbacks', 'punt_touchbacks', 'count', true, 'kicking'],
  ['puntsBlocked', 'punts_blocked', 'count', true, 'kicking'],
  ['fairCatches', 'fair_catches', 'count', true, 'kicking'],
  ['tacklesSolo', 'tackles_solo', 'count', true, 'defense'],
  ['tacklesAssisted', 'tackles_assisted', 'count', true, 'defense'],
  ['tacklesForLoss', 'tackles_for_loss', 'count', true, 'defense'],
  ['sacks', 'sacks', 'count', true, 'defense'],
  ['interceptions', 'interceptions', 'count', true, 'defense'],
  ['forcedFumbles', 'forced_fumbles', 'count', true, 'defense'],
  ['fumbleRecoveries', 'fumble_recoveries', 'count', true, 'defense'],
  ['safeties', 'safeties', 'count', true, 'defense'],
] as const satisfies readonly Field[];
type SharedField = Extract<(typeof fields)[number], { 3: true }>;
/** Player metrics a Team also carries, as the sum of its Players' totals. */
export const shared = fields.filter((field): field is SharedField => field[3]);
/** Team-only metrics: every accepted foul against a Team, as the NFL counts penalties. */
export const teamOnly = [
  ['penalties', 'penalties', 'count', true, 'penalties'],
  ['penaltyYards', 'penalty_yards', 'count', true, 'penalties'],
] as const satisfies readonly Field[];
export const situational = [
  ['firstDowns', 'first_downs', 'count', true, 'advancement'],
  ['firstDownsRush', 'first_downs_rush', 'count', true, 'advancement'],
  ['firstDownsPass', 'first_downs_pass', 'count', true, 'advancement'],
  ['firstDownsPenalty', 'first_downs_penalty', 'count', true, 'advancement'],
  ['thirdDownAttempts', 'third_down_attempts', 'count', true, 'advancement'],
  ['thirdDownConversions', 'third_down_conversions', 'count', true, 'advancement'],
  ['fourthDownAttempts', 'fourth_down_attempts', 'count', true, 'advancement'],
  ['fourthDownConversions', 'fourth_down_conversions', 'count', true, 'advancement'],
  ['twoPointAttempts', 'two_point_attempts', 'count', true, 'advancement'],
  ['twoPointMade', 'two_point_made', 'count', true, 'advancement'],
  ['drives', 'drives', 'count', true, 'possession'],
  ['driveStartYards', 'drive_start_yards', 'count', true, 'possession'],
  ['timeOfPossession', 'time_of_possession', 'count', true, 'possession'],
] as const satisfies readonly Field[];
export const derived = [
  ['netPassYards', 'net_pass_yards', 'yards', true, 'derived'],
  ['totalYards', 'total_yards', 'yards', true, 'derived'],
  ['turnovers', 'turnovers', 'count', true, 'derived'],
  ...situational,
] as const satisfies readonly Field[];
export const teamFields = [...shared, ...teamOnly, ...derived];
/** A Team's points, in total and by Period; stored beside its metrics. */
export const scoring = [
  ['points', 'points', 'count', true, 'scoring'],
  ['pointsQ1', 'points_q1', 'count', true, 'scoring'],
  ['pointsQ2', 'points_q2', 'count', true, 'scoring'],
  ['pointsQ3', 'points_q3', 'count', true, 'scoring'],
  ['pointsQ4', 'points_q4', 'count', true, 'scoring'],
  ['pointsOt', 'points_ot', 'count', true, 'scoring'],
] as const satisfies readonly Field[];
/** A Player's Player First Downs and Fourth Down Conversions, which the Game Recorder counts in his Sideline Stats. */
export const firstDownCredits = [
  ['rushFirstDowns', 'rush_first_downs', 'count', false, 'sideline'],
  ['passFirstDowns', 'pass_first_downs', 'count', false, 'sideline'],
  ['receivingFirstDowns', 'receiving_first_downs', 'count', false, 'sideline'],
  ['rushFourthDownConversions', 'rush_fourth_down_conversions', 'count', false, 'sideline'],
  ['passFourthDownConversions', 'pass_fourth_down_conversions', 'count', false, 'sideline'],
  ['receivingFourthDownConversions', 'receiving_fourth_down_conversions', 'count', false, 'sideline'],
] as const satisfies readonly Field[];
/** A Player's Game played and his Sideline Stats; stored beside his metrics. */
export const sideline = [
  ['gamesPlayed', 'games_played', 'count', false, 'sideline'],
  ['snaps', 'snaps', 'count', false, 'sideline'],
  ...firstDownCredits,
] as const satisfies readonly Field[];

type PlayerKey = (typeof fields)[number][0];
type LongField = Extract<(typeof fields)[number], { length: 6 }>;
const longFields = fields.filter((field): field is LongField => field.length === 6);
/** Each `yards` metric with a long, and the long that keeps its largest single-action total. */
export const longOfYards: ReadonlyMap<PlayerKey, PlayerKey> = new Map(
  longFields.flatMap(([key, , , , , yards]) => (yards === null ? [] : [[yards, key] as const])),
);
/** Long metrics credited directly with each distance, such as the longest Field Goal made. */
export const directLongs: ReadonlySet<PlayerKey> = new Set(
  longFields.flatMap(([key, , , , , yards]) => (yards === null ? [key] : [])),
);
for (const yards of longOfYards.keys())
  if (!fields.some(([key, , kind]) => key === yards && kind === 'yards'))
    throw new Error(`A long metric must track a yards metric, not ${yards}`);

export type PlayerMetrics = Record<(typeof fields)[number][0], number>;
export type SharedTeamMetrics = Record<SharedField[0], number>;
export type TeamMetrics = Record<(typeof teamFields)[number][0], number>;
export type PlayerMetricRow = Record<(typeof fields)[number][1], number>;
export type TeamMetricRow = Record<(typeof teamFields)[number][1], number>;
export type FirstDownCredits = Record<(typeof firstDownCredits)[number][0], number>;
export type FirstDownCreditRow = Record<(typeof firstDownCredits)[number][1], number>;
export type TeamPoints = Record<(typeof scoring)[number][0], number>;
export type TeamPointsRow = Record<(typeof scoring)[number][1], number>;
/** Every stored Team Game Stats column: its metrics and its points. */
export type TeamStatColumn = (typeof teamFields | typeof scoring)[number][1];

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
export function teamPointsToRow(stats: TeamPoints): TeamPointsRow {
  return record(scoring.map(([key, column]) => [column, stats[key]]));
}
export const firstDownCreditKeys = firstDownCredits.map(([key]) => key);
export function emptyFirstDownCredits(): FirstDownCredits {
  return record(firstDownCredits.map(([key]) => [key, 0]));
}
/** Adds one Rushing, Passing, or Receiving First Down to `credits`, and a Fourth Down Conversion when `down` is 4. */
export function addFirstDownCredit(
  credits: FirstDownCredits,
  kind: 'rush' | 'pass' | 'receiving',
  down: number | null,
): void {
  credits[`${kind}FirstDowns`]++;
  if (down === 4) credits[`${kind}FourthDownConversions`]++;
}
export function firstDownCreditsToRow(credits: FirstDownCredits): FirstDownCreditRow {
  return record(firstDownCredits.map(([key, column]) => [column, credits[key]]));
}
export function firstDownCreditsFromRow(data: Record<string, unknown>): Record<string, unknown> {
  return record(firstDownCredits.map(([key, column]) => [key, data[column]]));
}
export function teamPointsFromRow(data: Record<string, unknown>): Record<string, unknown> {
  return record(scoring.map(([key, column]) => [key, data[column]]));
}
export function playerMetricsFromRow(data: Record<string, unknown>): Record<string, unknown> {
  return record(fields.map(([key, column]) => [key, data[column]]));
}
export function teamMetricsFromRow(data: Record<string, unknown>): Record<string, unknown> {
  return record(teamFields.map(([key, column]) => [key, data[column]]));
}

function parseMetrics<K extends string>(
  list: readonly (readonly [K, string, Kind, boolean, ...unknown[]])[],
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
/** A Player's Player First Downs and Fourth Down Conversions, each a nonnegative integer. */
export function parseFirstDownCredits(data: Record<string, unknown>): FirstDownCredits {
  return parseMetrics(firstDownCredits, data);
}
/** A Team's points, each a nonnegative integer. */
export function parseTeamPoints(data: Record<string, unknown>): TeamPoints {
  return parseMetrics(scoring, data);
}
export function parseTeamMetrics(data: Record<string, unknown>): TeamMetrics {
  return parseMetrics(teamFields, data);
}
