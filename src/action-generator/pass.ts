// Passes, sacks, interceptions, and scrambles, ported from GameSim's doPass, doSack, and doInterception.
import { at, longSnapper, type RatedPlayer } from '../personnel.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction, pick } from './ball.ts';
import { fumble, fumbleChance } from './fumble.ts';
import { generateRush } from './rush.ts';
import { endCarry, safety } from './tackle.ts';

/** GameSim keeps the Clock running after 75% of completions; the rest end out of bounds. */
const COMPLETION_CLOCK_RUNNING = 0.75;

const bound = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function sackChance(context: ActionContext, quarterback: RatedPlayer): number {
  const { ratings } = context;
  return (0.06 * ratings.passRushing) / (0.5 * (quarterback.composites.avoidingSacks + ratings.passBlocking));
}

function interceptionChance(context: ActionContext, quarterback: RatedPlayer, defender: RatedPlayer): number {
  const { ratings } = context;
  return (
    (((0.004 * ratings.passCoverage + 0.022 * defender.composites.passCoverage) /
      (0.5 * (quarterback.composites.passingVision + quarterback.composites.passingAccuracy))) *
      ratings.passRushing) /
    ratings.passBlocking
  );
}

function completionChance(
  context: ActionContext,
  quarterback: RatedPlayer,
  target: RatedPlayer,
  defender: RatedPlayer,
): number {
  const { ratings } = context;
  const q = quarterback.composites;
  const factor =
    ((0.2 *
      (target.composites.catching +
        target.composites.gettingOpen +
        q.passingAccuracy +
        q.passingDeep +
        q.passingVision)) /
      (0.5 * (defender.composites.passCoverage + ratings.passCoverage))) *
    Math.sqrt(ratings.passBlocking / ratings.passRushing);
  return bound(0.19 + 0.4 * factor ** 1.25, 0, 0.95);
}

/** GameSim scrambles more with a QB who would rate well as a running back. */
function scrambleChance(quarterback: RatedPlayer): number {
  return 0.01 + Math.max(0, (0.35 * (quarterback.positionRatings.RB - 30)) / 100);
}

/**
 * A dropback. In GameSim's order: a fumble on the dropback, a sack, a scramble, or a throw. A throw draws one yardage
 * for the target, then separate completion and interception rolls; an interception wins over a completion.
 */
export function generatePass(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense, defense } = context;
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
    // GameSim times a sack on its own, without the dropback.
    log.addSeconds(random.int(3, 8));
    return log.finish(state.clockSecondsRemaining);
  }

  if (scrambleChance(quarterback) > random.next()) return generateRush(context, state, { scramble: true });

  const target = pick(context, offense, {
    rating: random.next() < 0.2 ? 'catching' : 'gettingOpen',
    positions: ['WR', 'TE', 'RB'],
    power: 1.5,
  });
  // Passes to running backs are usually short, more so for those who get open poorly.
  const isBack = offense.lineup.get('RB')?.includes(target) ?? false;
  const backFactor = isBack && random.next() < 0.75 ? target.composites.gettingOpen : 1;
  const mean = bound((backFactor * 8.6 * context.ratings.passBlocking) / context.ratings.passRushing, -5, 100);
  let raw = Math.round(random.truncGauss(mean, backFactor * 7, -5, 100));
  if (random.next() < quarterback.composites.passingDeep * 0.05) raw += random.int(0, 109);
  raw += Math.round((target.composites.speed - 0.5) * 6);
  if (random.next() < target.composites.speed * 0.025) raw += random.int(0, 109);
  if (raw < 0) raw += random.int(0, 5);
  const yards = bound(raw, ownGoal, state.yardsToGoal);
  const defender = pick(context, defense, { rating: 'passCoverage', power: 2 });
  const complete = random.next() < completionChance(context, quarterback, target, defender);
  const intercepted = random.next() < interceptionChance(context, quarterback, defender);

  dropback();
  log.addSeconds(dropbackSeconds);
  if (intercepted) {
    interception(context, log, { quarterback, interceptor: defender, yards, state });
    return log.finish(state.clockSecondsRemaining);
  }
  log.addSeconds(Math.abs(yards) / 20);
  if (!complete) {
    log.add({
      eventName: 'passIncomplete',
      possessionTeamId: team,
      main: quarterback,
      related: target,
      eventYards: yards,
    });
    return log.finish(state.clockSecondsRemaining);
  }
  log.add({ eventName: 'passComplete', possessionTeamId: team, main: quarterback, related: target, eventYards: yards });
  if (yards === state.yardsToGoal) log.add({ eventName: 'touchdown', possessionTeamId: team, main: target });
  else if (yards === ownGoal) safety(context, log, target);
  else if (random.next() < fumbleChance(context, target)) fumble(context, log, target, state.yardsToGoal - yards);
  else
    endCarry(context, log, {
      carrier: target,
      offense,
      defense,
      yardsFromScrimmage: yards,
      stopsClock: random.next() >= COMPLETION_CLOCK_RUNNING,
    });
  return log.finish(state.clockSecondsRemaining);
}

/**
 * The defender intercepts `yards` downfield and returns it by GameSim's draw. A pick in the end zone that is not run
 * out is a touchback. Clash leaves out GameSim's return fumbles (well under 1% of returns), whose lost branch needs a
 * separate continuation Play, and stops a return one yard short of a safety, which Clash excludes.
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
  else if (returned === ahead) log.add({ eventName: 'touchdown', possessionTeamId: defense.team, main: interceptor });
  else endCarry(context, log, { carrier: interceptor, offense: defense, defense: offense, stopsClock: false });
}
