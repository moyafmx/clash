// Kickoffs and onside kicks, ported from GameSim's doKickoff. The context's offense is the kicking Team.
import { at } from '../personnel.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction, pick } from './ball.ts';
import { endCarry } from './tackle.ts';

/**
 * GameSim picks where the kick lands, as the receiving Team's yard line (negative in the end zone): 5 yards deep to the
 * 15 with its 35-yard touchback setting, up to 30 yards shorter for a weak leg, and the 15 to the 35 on a free kick
 * after a safety. A kick 10 or more yards deep is a touchback, and 80% of those landing in the end zone are downed.
 * Clash marks a kick landing between the goal line and the 20 as first touching the landing zone.
 */
export function generateKickoff(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense: kicking, defense: receiving } = context;
  const log = new ActionLog();
  const kicker = at(kicking.lineup, 'K');
  const power = kicker.composites.kickingPower;
  const adjust = power < 0.7 ? Math.round(30 * (0.7 - power)) : 0;
  const afterSafety = state.yardsToGoal < 35;
  const kickTo = afterSafety ? random.int(15 + adjust, 35 + adjust) : random.int(-5 + adjust, 15 + adjust);
  const touchback = kickTo <= -10 || (kickTo < 0 && random.next() < 0.8);
  const team = receiving.team;
  // Travel toward the receiving Team's goal is negative; the spot it lands is `100 - kickTo` from scoring.
  log.add({
    eventName: 'kickoff',
    possessionTeamId: team,
    related: kicker,
    eventYards: state.yardsToGoal - (100 - kickTo),
  });
  log.add({
    eventName: 'kickFirstTouch',
    possessionTeamId: team,
    eventDetails: kickTo >= 0 && kickTo <= 20 ? 'landingZone' : null,
  });
  if (touchback) {
    log.add({ eventName: 'touchback', possessionTeamId: team, related: kicker });
    return log.finish(state.clockSecondsRemaining);
  }
  const returner = at(receiving.lineup, 'KR');
  let raw = Math.round(random.truncGauss(15 + 10 * returner.composites.rushing, 5, -10, 109));
  if (random.next() < returner.composites.speed ** 3 * 0.025) raw += random.int(0, 109);
  // A return reaching the kicking Team's goal scores; Clash excludes Kickoff safeties, so it stops at the 1.
  const ahead = 100 - kickTo;
  const returned = Math.min(ahead, Math.max(1 - kickTo, raw));
  log.addSeconds(Math.abs(returned) / 8);
  log.add({ eventName: 'kickoffReturn', possessionTeamId: team, main: returner, eventYards: returned });
  if (returned === ahead) log.add({ eventName: 'touchdown', possessionTeamId: team, main: returner });
  else endCarry(context, log, { carrier: returner, offense: receiving, defense: kicking, stopsClock: false });
  return log.finish(state.clockSecondsRemaining);
}

/**
 * GameSim's onside kick lands at the receiving Team's 40 to 55 and the kicking Team recovers 10% of the time, with
 * no return. A receiving-Team recoverer returns it 0 to 5 yards, or the length of the field 0.3% of the time.
 */
export function generateOnsideKick(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense: kicking, defense: receiving } = context;
  const log = new ActionLog();
  const kicker = at(kicking.lineup, 'K');
  log.addSeconds(random.int(2, 5));
  const kickTo = random.int(40, 55);
  log.add({
    eventName: 'onsideKick',
    possessionTeamId: kicking.team,
    related: kicker,
    eventYards: state.yardsToGoal - kickTo,
  });
  if (random.next() < 0.1) {
    log.add({ eventName: 'onsideKickSuccessful', possessionTeamId: kicking.team, related: pick(context, kicking) });
    log.add({ eventName: 'tackleInbounds', possessionTeamId: kicking.team });
    return log.finish(state.clockSecondsRemaining);
  }
  const recoverer = pick(context, receiving);
  log.add({ eventName: 'onsideKickFailed', possessionTeamId: kicking.team, related: recoverer });
  log.add({ eventName: 'possessionChange', possessionTeamId: kicking.team, related: recoverer });
  const ahead = 100 - kickTo;
  const returned = Math.min(ahead, random.next() < 0.003 ? 100 : random.int(0, 5));
  log.addSeconds(Math.abs(returned) / 8);
  log.add({ eventName: 'onsideKickReturn', possessionTeamId: receiving.team, main: recoverer, eventYards: returned });
  if (returned === ahead) log.add({ eventName: 'touchdown', possessionTeamId: receiving.team, main: recoverer });
  else endCarry(context, log, { carrier: recoverer, offense: receiving, defense: kicking, stopsClock: false });
  return log.finish(state.clockSecondsRemaining);
}
