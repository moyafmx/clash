// Field goals and extra points.
import { at, longSnapper, type RatedPlayer } from '../personnel.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction } from './action.ts';
import { blockChance, blocker } from './blocked-kick.ts';

// NFL regular seasons 2021–25. Pool attempts under 30 yards.
const FIELD_GOAL_BLOCK_RATES = [
  [30, 0.0043],
  [40, 0.0167],
  [50, 0.0233],
  [60, 0.027],
] as const;
const LONG_FIELD_GOAL_BLOCK_RATE = 0.0882;
function fieldGoalBlockRate(distance: number) {
  return FIELD_GOAL_BLOCK_RATES.find(([below]) => distance < below)?.[1] ?? LONG_FIELD_GOAL_BLOCK_RATE;
}

const EXTRA_POINT_BLOCK_RATE = 0.007;

/** The kick distance: the spot 7 yards behind the line plus the 10-yard end zone. */
const ADDED_YARDS = 17;

/** The make rate by kick distance, as [shortest distance it does not cover, rate]. */
const MAKE_RATES: readonly (readonly [number, number])[] = [
  [20, 0.99],
  [30, 0.98],
  [35, 0.95],
  [37, 0.94],
  [38, 0.93],
  [39, 0.92],
  [40, 0.91],
  [41, 0.89],
  [42, 0.87],
  [43, 0.85],
  [44, 0.83],
  [45, 0.81],
  [46, 0.79],
  [47, 0.77],
  [48, 0.75],
  [49, 0.73],
  [50, 0.71],
  [51, 0.69],
  [52, 0.65],
  [53, 0.61],
  [54, 0.59],
  [55, 0.55],
  [56, 0.51],
  [57, 0.47],
  [58, 0.43],
  [59, 0.39],
  [60, 0.35],
  [61, 0.3],
  [62, 0.25],
  [63, 0.2],
  [64, 0.1],
  [65, 0.05],
  [70, 0.005],
  [75, 0.0001],
  [80, 0.000001],
];

/** A strong leg plays the kick as shorter; accuracy adds up to half the remaining miss or make chance. */
export function makeChance(kicker: RatedPlayer, yardsToGoal: number): number {
  const distance = yardsToGoal + ADDED_YARDS - (kicker.composites.kickingPower - 0.75) * 20;
  const base = Math.min(0.99, MAKE_RATES.find(([below]) => distance < below)?.[1] ?? 0);
  const boost = Math.min((kicker.composites.kickingAccuracy - 0.7) / 3, (1 - base) / 2, base / 2);
  return base + boost;
}

function kick(context: ActionContext, state: GameStateValues, kind: 'fieldGoal' | 'extraPoint'): GeneratedAction {
  const { random, offense } = context;
  const log = new ActionLog();
  const kicker = at(offense.lineup, 'K');
  const holder = at(offense.lineup, 'P');
  const make = makeChance(kicker, state.yardsToGoal);
  const base = kind === 'extraPoint' ? EXTRA_POINT_BLOCK_RATE : fieldGoalBlockRate(state.yardsToGoal + ADDED_YARDS);
  const risk = blockChance(context, 'fieldGoal', base);
  const blocked = context.capBlockedKickProbability ? Math.min(1 - make, risk) : risk;
  // A block uses up misses first. Only the excess can displace a make.
  const draw = random.next();
  const made = draw < blocked + make;
  const team = offense.team;
  log.add({ eventName: 'snap', possessionTeamId: team, main: holder, related: longSnapper(offense.lineup) });
  if (kind === 'extraPoint') {
    log.add({ eventName: 'extraPointKick', possessionTeamId: team, main: kicker });
    if (draw < blocked) {
      log.add({
        eventName: 'extraPointBlocked',
        possessionTeamId: team,
        main: kicker,
        related: blocker(context, 'fieldGoal'),
      });
      return log.finish(state.clockSecondsRemaining);
    }
    log.add({ eventName: made ? 'extraPointGood' : 'extraPointMissed', possessionTeamId: team, main: kicker });
    return log.finish(state.clockSecondsRemaining);
  }
  if (draw < blocked) {
    log.addSeconds(random.int(2, 3));
    log.add({
      eventName: 'fieldGoalKick',
      possessionTeamId: team,
      main: kicker,
      eventYards: Math.max(-7, state.yardsToGoal - 99),
    });
    log.add({
      eventName: 'fieldGoalBlocked',
      possessionTeamId: team,
      main: kicker,
      related: blocker(context, 'fieldGoal'),
    });
    log.add({ eventName: 'possessionChange', possessionTeamId: team });
    return log.finish(state.clockSecondsRemaining);
  }
  // A miss takes 4 to 6 seconds and a good kick 4 to 5, the most the Rulebook allows.
  log.addSeconds(Math.min(random.int(4, 6), made ? 5 : 6));
  log.add({ eventName: 'fieldGoalKick', possessionTeamId: team, main: kicker });
  log.add({ eventName: made ? 'fieldGoalGood' : 'fieldGoalMissed', possessionTeamId: team, main: kicker });
  return log.finish(state.clockSecondsRemaining);
}

export const generateFieldGoal = (context: ActionContext, state: GameStateValues) => kick(context, state, 'fieldGoal');
export const generateExtraPoint = (context: ActionContext, state: GameStateValues) =>
  kick(context, state, 'extraPoint');
