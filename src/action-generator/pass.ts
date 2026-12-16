// Passes, sacks, interceptions, and scrambles.
import { at, longSnapper, type RatedPlayer } from '../personnel.ts';
import { bound } from '../random.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction, pick, redZoneFactor } from './action.ts';
import { fumble, fumbleChance } from './fumble.ts';
import { finishCarry, generateRush } from './rush.ts';
import { endReturn } from './tackle.ts';

/** The Clock keeps running after 75% of completions; the rest end out of bounds. */
const COMPLETION_CLOCK_RUNNING = 0.75;
const TE_NEUTRAL_GETTING_OPEN = 0.556;
const TE_TARGET_POWER = 1.8;
const RB_LONG_BONUS_REDUCTION = 0.45;

/** Target and completion tuning, one set for scrimmage Plays and one for two-point conversions. */
interface PassTuning {
  /** The share of each WR's target weight spread evenly across the WRs. */
  equalWrShare: number;
  targetWeight: (target: RatedPlayer, yardsToGoal: number) => number;
  /** Added to the completion chance by the target's position, with `other` for every other position. */
  completionAdjustment: Partial<Record<RatedPlayer['player']['position'], number>> & { other: number };
  /** The share of throws that fall incomplete with no identified receiver. */
  untargetedShare: number;
  /** Whether long RB gains and WR and TE gains outside the red zone are reshaped. */
  reshapeGains: boolean;
}
const SCRIMMAGE: PassTuning = {
  equalWrShare: 0.8,
  targetWeight,
  completionAdjustment: { RB: 0.196, WR: -0.038, TE: 0.067, other: 0 },
  untargetedShare: 0.043,
  reshapeGains: true,
};
const CONVERSION: PassTuning = {
  equalWrShare: 0,
  targetWeight: target => (target.player.position === 'RB' ? 0.55 : 1),
  completionAdjustment: { other: 0.025 },
  untargetedShare: 0,
  reshapeGains: false,
};

function targetWeight(target: RatedPlayer, yardsToGoal: number): number {
  if (target.player.position === 'TE')
    return 0.6 * (target.composites.gettingOpen / TE_NEUTRAL_GETTING_OPEN) ** TE_TARGET_POWER;
  if (target.player.position !== 'RB') return 1;
  const receiving = 0.8 * target.composites.gettingOpen + 0.2 * target.composites.catching;
  const power = yardsToGoal <= 20 ? 1.5 : 0.5;
  return 0.75 * (receiving / 0.41) ** power;
}

function sackChance(context: ActionContext, quarterback: RatedPlayer): number {
  const { onFieldRatings } = context;
  return (
    (0.06 * onFieldRatings.passRushing) / (0.5 * (quarterback.composites.avoidingSacks + onFieldRatings.passBlocking))
  );
}

function interceptionChance(context: ActionContext, quarterback: RatedPlayer, defender: RatedPlayer): number {
  const { onFieldRatings } = context;
  return (
    (((0.0035 * onFieldRatings.passCoverage + 0.019 * defender.composites.passCoverage) /
      (0.5 * (quarterback.composites.passingVision + quarterback.composites.passingAccuracy))) *
      onFieldRatings.passRushing) /
    onFieldRatings.passBlocking
  );
}

function completionChance(
  context: ActionContext,
  tuning: PassTuning,
  quarterback: RatedPlayer,
  target: RatedPlayer,
  defender: RatedPlayer,
): number {
  const { onFieldRatings } = context;
  const q = quarterback.composites;
  const factor =
    ((0.2 *
      (target.composites.catching +
        target.composites.gettingOpen +
        q.passingAccuracy +
        q.passingDeep +
        q.passingVision)) /
      (0.5 * (defender.composites.passCoverage + onFieldRatings.passCoverage))) *
    Math.sqrt(onFieldRatings.passBlocking / onFieldRatings.passRushing);
  const adjustment = tuning.completionAdjustment[target.player.position] ?? tuning.completionAdjustment.other;
  return bound(0.22 + 0.4 * factor ** 1.25 + adjustment, 0, 0.95);
}

/** A QB who would rate well as a running back scrambles more. */
function scrambleChance(quarterback: RatedPlayer): number {
  return 0.02 + Math.max(0, (0.7 * (quarterback.positionRatings.RB - 30)) / 100);
}

/**
 * A dropback, in this order: a fumble on the dropback, a sack, a scramble, or a throw. A throw draws one yardage
 * for the target, then separate completion and interception rolls; an interception wins over a completion.
 */
export function generatePass(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense, defense } = context;
  const tuning = context.conversion ? CONVERSION : SCRIMMAGE;
  const team = offense.team;
  const quarterback = at(offense.lineup, 'QB');
  const ownGoal = -(100 - state.yardsToGoal);
  const log = new ActionLog();
  const dropback = () => {
    log.add({ eventName: 'snap', possessionTeamId: team, main: quarterback, related: longSnapper(offense.lineup) });
    log.add({ eventName: 'dropback', possessionTeamId: team, main: quarterback });
  };
  const dropbackSeconds = random.int(2, 6);

  // Clash records dropback fumbles 2 to 10 yards behind the line and never in the own end zone.
  const fumbleRoom = Math.min(10, 100 - state.yardsToGoal - 1);
  if (random.next() < 0.75 && random.next() < fumbleChance(context, quarterback) && fumbleRoom >= 2) {
    const loss = random.int(2, fumbleRoom);
    dropback();
    log.addSeconds(dropbackSeconds);
    fumble(context, log, quarterback, state.yardsToGoal + loss, { eventYards: -loss });
    return log.finish(state.clockSecondsRemaining);
  }

  if (random.next() < sackChance(context, quarterback)) {
    const sacker = pick(context, defense, { rating: 'passRushing', power: 5 });
    const yards = Math.max(random.int(-12, -1), ownGoal);
    dropback();
    log.add({ eventName: 'sack', possessionTeamId: team, main: quarterback, related: sacker, eventYards: yards });
    log.add({ eventName: 'tackleInbounds', possessionTeamId: team, main: quarterback, related: sacker });
    if (yards === ownGoal) log.add({ eventName: 'safety', possessionTeamId: team, main: quarterback });
    // A sack is timed on its own, without the dropback.
    log.addSeconds(random.int(3, 8));
    return log.finish(state.clockSecondsRemaining);
  }

  if (scrambleChance(quarterback) > random.next()) return generateRush(context, state, { scramble: true });

  const target = pick(context, offense, {
    rating: random.next() < 0.2 ? 'catching' : 'gettingOpen',
    positions: ['WR', 'TE', 'RB'],
    power: 1.5,
    equalWrShare: tuning.equalWrShare,
    multiplier: target => tuning.targetWeight(target, state.yardsToGoal),
  });
  // Passes to running backs are usually short, more so for those who get open poorly.
  const isBack = offense.lineup.get('RB')?.includes(target) ?? false;
  const backFactor = isBack && random.next() < 0.75 ? target.composites.gettingOpen : 1;
  const mean = bound(
    (redZoneFactor(state.yardsToGoal) * backFactor * 8.6 * context.onFieldRatings.passBlocking) /
      context.onFieldRatings.passRushing,
    -5,
    100,
  );
  let raw = Math.round(random.truncGauss(mean, backFactor * 7, -5, 100));
  const deepBonus = random.next() < quarterback.composites.passingDeep * 0.05 ? random.int(0, 109) : 0;
  raw += Math.round((target.composites.speed - 0.5) * 6);
  const speedBonus = random.next() < target.composites.speed * 0.025 ? random.int(0, 109) : 0;
  const bonus = deepBonus + speedBonus;
  raw += bonus;
  if (raw < 0) raw += random.int(0, 5);
  const defender = pick(context, defense, { rating: 'passCoverage', power: 2 });
  // Reserve the upper end of the same draw for incompletions without an identified receiver.
  const draw = random.next();
  const targetedShare = 1 - tuning.untargetedShare;
  const complete = draw < targetedShare * completionChance(context, tuning, quarterback, target, defender);
  const intercepted = random.next() < interceptionChance(context, quarterback, defender);

  // Reduce long RB scores before capping the gain at the goal line.
  if (complete && !intercepted && tuning.reshapeGains && target.player.position === 'RB' && state.yardsToGoal >= 40)
    raw -= Math.round(bonus * RB_LONG_BONUS_REDUCTION);
  const depth = bound(raw, ownGoal, state.yardsToGoal);
  dropback();
  log.addSeconds(dropbackSeconds);
  if (intercepted) {
    interception(context, log, { quarterback, interceptor: defender, yards: depth, state });
    return log.finish(state.clockSecondsRemaining);
  }
  const yards = complete && tuning.reshapeGains ? completionYards(context, state, target, depth) : depth;
  log.addSeconds(Math.abs(yards) / 20);
  if (!complete) {
    log.add({
      eventName: 'passIncomplete',
      possessionTeamId: team,
      main: quarterback,
      related: draw < targetedShare ? target : undefined,
      eventYards: yards,
    });
    return log.finish(state.clockSecondsRemaining);
  }
  log.add({ eventName: 'passComplete', possessionTeamId: team, main: quarterback, related: target, eventYards: yards });
  finishCarry(context, log, {
    carrier: target,
    yards,
    state,
    kind: 'reception',
    clockRunning: COMPLETION_CLOCK_RUNNING,
  });
  return log.finish(state.clockSecondsRemaining);
}

// Outside the red zone, redistribute completed gains without changing the throw or interception rolls.
function completionYards(context: ActionContext, state: GameStateValues, target: RatedPlayer, yards: number): number {
  const { random } = context;
  const { yardsToGoal, yardsToDown } = state;
  if (yardsToGoal <= 20) return yards;

  if (target.player.position === 'TE') {
    // Keep touchdowns and the line to gain intact.
    if (yards < 12 || yards >= yardsToGoal || yards < (yardsToDown ?? 0)) return yards;
    return Math.max(yardsToDown ?? 0, yards - 3);
  }
  if (target.player.position !== 'WR') return yards;
  if (yards >= 60 && random.next() < 0.35) return random.int(40, 59);
  if (yards < 10 || yards > 19) return yards;

  const roll = random.next();
  if (roll < 0.14) return yardsToGoal >= 35 ? Math.min(yardsToGoal, random.int(30, 46)) : yards;
  return roll < 0.31 ? random.int(6, 9) : yards;
}

/**
 * The defender intercepts `yards` downfield and returns it by a random draw. A pick in the end zone that is not run
 * out is a touchback. The returner never fumbles, since a lost fumble would need a separate continuation Play, and a
 * return stops one yard short of a safety, which Clash excludes.
 */
function interception(
  context: ActionContext,
  log: ActionLog,
  pass: { quarterback: RatedPlayer; interceptor: RatedPlayer; yards: number; state: GameStateValues },
): void {
  const { random, offense, defense } = context;
  const { quarterback, interceptor, yards, state } = pass;
  log.add({
    eventName: 'interception',
    possessionTeamId: offense.team,
    main: quarterback,
    related: interceptor,
    eventYards: yards,
  });
  log.add({ eventName: 'possessionChange', possessionTeamId: offense.team, related: interceptor });
  const inEndZone = yards === state.yardsToGoal;
  // Distance the intercepting Team needs to score from the spot of the catch.
  const ahead = 100 - (state.yardsToGoal - yards);
  let raw = Math.round(random.truncGauss(4, 6, -5, 15));
  if (random.next() < 0.075) raw += random.int(0, 109);
  const touchback = inEndZone && raw <= 0;
  const returned = touchback ? 0 : bound(raw, -(100 - ahead - 1), ahead);
  log.addSeconds(Math.abs(returned) / 8);
  log.add({ eventName: 'interceptionReturn', possessionTeamId: defense.team, main: interceptor, eventYards: returned });
  if (touchback) log.add({ eventName: 'touchback', possessionTeamId: defense.team, main: interceptor });
  else endReturn(context, log, { returner: interceptor, yards: returned, ahead });
}
