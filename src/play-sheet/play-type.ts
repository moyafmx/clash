// Scrimmage decisions as an ordered rule table. The first rule that returns a
// choice the Rulebook allows wins; the last always does.
import { KNEEL_SECONDS, makeChance } from '../action-generator.ts';
import type { TeamId } from '../football-entities.ts';
import { bound } from '../random.ts';
import { periodEndsHalf, profile, REGULATION_QUARTERS, type Situation } from './situation.ts';

export type ScrimmageChoice = 'kneel' | 'run' | 'pass' | 'punt' | 'fieldGoal';

const DOWNS = 4;
const TWO_MINUTE_WARNING = 120;
/**
 * The fewest seconds a kneel uses with the Clock running, and with a timeout stopping it after the action. The fewest,
 * so that a planned kneel-out runs out the Clock however the simulation times each kneel.
 */
const SECONDS_PER_KNEEL = KNEEL_SECONDS.action[0] + KNEEL_SECONDS.untilSnap[0];
const SECONDS_PER_KNEEL_TIMEOUT = KNEEL_SECONDS.action[0];
const YARDS_PER_KNEEL = 3;

/** The make chance for the deciding Team's kicker from the current spot. */
const fieldGoalChance = (situation: Situation) =>
  makeChance(profile(situation, situation.team).kicker, situation.state.yardsToGoal);

/** Clock left after kneeling out `downs`, with `timeouts` stops (the Two-Minute Warning counts as one). */
function secondsAfterKneels(situation: Situation, downs: number, timeouts: number): number {
  const seconds = situation.state.clockSecondsRemaining;
  const stops = Math.min(timeouts + (seconds > TWO_MINUTE_WARNING ? 1 : 0), downs);
  return seconds - (SECONDS_PER_KNEEL_TIMEOUT * stops + SECONDS_PER_KNEEL * (downs - stops));
}

const timeoutsOf = (situation: Situation, team: TeamId) =>
  team === situation.state.homeTeamId ? situation.state.homeTimeouts : situation.state.awayTimeouts;

/** Behind by more than a field goal late, or on the second overtime possession, a field goal does not help. */
const needTouchdown = ({ quarter, pointsDown, state, firstOvertimePossession }: Situation) =>
  quarter >= REGULATION_QUARTERS &&
  pointsDown > 3 &&
  (state.clockSecondsRemaining <= TWO_MINUTE_WARNING || (quarter > REGULATION_QUARTERS && !firstOvertimePossession));

/** Behind late in the 4th quarter with too little time to get the ball back, or behind in overtime. */
function neverPunt(situation: Situation): boolean {
  const { quarter, pointsDown } = situation;
  if (quarter > REGULATION_QUARTERS) return pointsDown > 0;
  if (quarter !== REGULATION_QUARTERS || pointsDown <= 0) return false;
  return secondsAfterKneels(situation, DOWNS - 1, timeoutsOf(situation, situation.team)) < 30;
}

const GOAL_LINE_POWER = 0.5;

/** Pass odds from both Teams' pre-game ratings, with desperation passing and runs near the goal line. */
function passChance(situation: Situation): number {
  const { quarter, pointsDown, state } = situation;
  const seconds = state.clockSecondsRemaining;
  const desperate =
    state.yardsToGoal > 3 &&
    quarter >= REGULATION_QUARTERS &&
    ((quarter > REGULATION_QUARTERS && pointsDown > 0) ||
      (pointsDown > 0 && seconds <= 120) ||
      (pointsDown > 8 && seconds <= 180) ||
      (pointsDown > 16 && seconds <= 240) ||
      (pointsDown > 24 && seconds <= 360));
  if (desperate) return 0.98;
  const offense = profile(situation, situation.team);
  const defense = profile(situation, situation.opponent).ratings;
  const offPassing = bound(
    ((5 * offense.quarterback.positionRatings.QB) / 100 + offense.ratings.receiving + offense.ratings.passBlocking) /
      7 -
      0.45,
    -1,
    1,
  );
  const scaledPassing = bound(offPassing * (0.5 / 0.25) + 0.25, 0, 1);
  const offRushing = bound(
    ((offense.ratings.rushing + offense.ratings.runBlocking) / 2 - 0.5) * (0.5 / 0.2) + 0.25,
    0,
    1,
  );
  const defPassing = bound(((defense.passRushing + defense.passCoverage) / 2 - 0.4) * (0.5 / 0.25) + 0.25, 0, 1);
  const defRushing = bound((defense.runStopping - 0.4) * (0.5 / 0.2) + 0.25, 0, 1);
  const passingTendency = 1.075 * bound(scaledPassing - 0.25 * defPassing, 0, 1);
  const rushingTendency = 0.925 * bound(offRushing - 0.25 * defRushing, 0, 1);
  let odds = 0.6;
  if (passingTendency > 0 || rushingTendency > 0)
    odds = bound((1.7 * passingTendency) / (1.7 * passingTendency + rushingTendency), 0.48, 0.68);
  // Inside the 5, run more the closer the goal line: the pass odds shrink by (6 − yards to goal)^GOAL_LINE_POWER.
  if (state.yardsToGoal <= 5) odds /= (6 - state.yardsToGoal) ** GOAL_LINE_POWER;
  return odds;
}

/** The odds of going for it on 4th down by distance, beyond the deciding Team's own 40. */
function goForItChance(situation: Situation, makeChance: number): number {
  const { quarter, pointsDown, state, firstOvertimePossession } = situation;
  // In overtime, a tied Game with a likely field goal kicks it.
  if (quarter > REGULATION_QUARTERS && !firstOvertimePossession && pointsDown === 0 && makeChance >= 0.7) return 0;
  if (100 - state.yardsToGoal < 40) return 0;
  const toGo = state.yardsToDown ?? 10;
  const inRange = state.yardsToGoal <= 31;
  const table: readonly (readonly [number, number])[] = [
    [1, state.yardsToGoal >= 2 && state.yardsToGoal <= 11 ? 0.8 : 0.9],
    [2, inRange ? 0.52 : 0.7],
    [3, inRange ? 0.32 : 0.55],
    [4, inRange ? 0.22 : 0.4],
    [5, 0.1],
    [7, 0.01],
    [10, 0.001],
  ];
  return table.find(([most]) => toGo <= most)?.[1] ?? 0;
}

type Rule = (situation: Situation) => ScrimmageChoice | undefined;

const scrimmageRules: readonly (readonly [string, Rule])[] = [
  [
    'kneel to run out a lead',
    situation => {
      const { quarter, pointsDown, state, random } = situation;
      if (quarter < REGULATION_QUARTERS || pointsDown >= 0 || state.down === null) return undefined;
      const downs = DOWNS - state.down;
      if (secondsAfterKneels(situation, downs, timeoutsOf(situation, situation.opponent)) >= 0) return undefined;
      if (100 - state.yardsToGoal > YARDS_PER_KNEEL * downs) return 'kneel';
      // No room to kneel, so usually run.
      return random.next() < 0.9 ? 'run' : undefined;
    },
  ],
  [
    'late field goal before the half or the end',
    situation =>
      situation.state.clockSecondsRemaining <= 10 &&
      periodEndsHalf(situation.quarter) &&
      !needTouchdown(situation) &&
      fieldGoalChance(situation) >=
        (situation.quarter >= REGULATION_QUARTERS && situation.pointsDown >= 0 ? 0.02 : 0.45)
        ? 'fieldGoal'
        : undefined,
  ],
  [
    'winning overtime field goal',
    situation =>
      situation.quarter > REGULATION_QUARTERS &&
      !situation.firstOvertimePossession &&
      situation.pointsDown < 3 &&
      fieldGoalChance(situation) >= 0.9
        ? 'fieldGoal'
        : undefined,
  ],
  [
    '4th down',
    situation => {
      const { state, quarter, pointsDown, random } = situation;
      if (state.down !== DOWNS || needTouchdown(situation)) return undefined;
      const makeChance = fieldGoalChance(situation);
      // Late in the 4th quarter, a field goal that takes the lead or adds a score.
      if (
        makeChance >= 0.5 &&
        quarter === REGULATION_QUARTERS &&
        state.clockSecondsRemaining <= 360 &&
        ((pointsDown >= 0 && pointsDown <= 2) || (pointsDown <= -4 && pointsDown >= -8))
      )
        return 'fieldGoal';
      if (random.next() <= Math.min(0.99, goForItChance(situation, makeChance))) return undefined;
      const range = bound((41 - state.yardsToGoal) / 6, 0, 1);
      const kick = Math.min(range, bound((makeChance - 0.2) / 0.5, 0, 1));
      if (kick === 1 || random.next() < kick) return 'fieldGoal';
      return neverPunt(situation) ? undefined : 'punt';
    },
  ],
  ['pass or run', situation => (situation.random.next() < passChance(situation) ? 'pass' : 'run')],
];

export function scrimmageChoice(situation: Situation, allows: (choice: ScrimmageChoice) => boolean): ScrimmageChoice {
  for (const [, rule] of scrimmageRules) {
    const choice = rule(situation);
    if (choice && allows(choice)) return choice;
  }
  return allows('pass') ? 'pass' : 'run';
}
