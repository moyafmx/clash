// Punts, ported from GameSim's doPunt.
import { at, longSnapper } from '../personnel.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction } from './ball.ts';
import { endCarry } from './tackle.ts';

/**
 * GameSim's punt averages 50 yards, up 6 or down 14 by punting power. A punt that would reach the end zone is aimed
 * short of it with a chance that grows with punting accuracy. It is either a touchback or returned; GameSim has no
 * fair catches, punts out of bounds, downed punts, or blocks.
 */
export function generatePunt(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense, defense } = context;
  const log = new ActionLog();
  const punter = at(offense.lineup, 'P');
  const scrimmage = 100 - state.yardsToGoal;
  let distance = Math.round(random.truncGauss(50 + (punter.composites.puntingPower - 0.7) * 20, 8, 25, 90));
  if (scrimmage + distance >= 100 && random.next() < punter.composites.puntingAccuracy ** 1.5 * 0.95)
    distance = random.int(Math.max(81, scrimmage), 99) - scrimmage;
  log.addSeconds(random.int(5, 9));
  log.add({ eventName: 'snap', possessionTeamId: offense.team, main: punter, related: longSnapper(offense.lineup) });
  if (scrimmage + distance >= 100) {
    log.add({ eventName: 'punt', possessionTeamId: offense.team, main: punter, eventYards: state.yardsToGoal });
    log.add({ eventName: 'possessionChange', possessionTeamId: offense.team });
    log.add({ eventName: 'touchback', possessionTeamId: defense.team, related: punter });
    return log.finish(state.clockSecondsRemaining);
  }
  log.add({ eventName: 'punt', possessionTeamId: offense.team, main: punter, eventYards: distance });
  const returner = at(defense.lineup, 'PR');
  log.add({ eventName: 'possessionChange', possessionTeamId: offense.team, related: returner });
  let raw = Math.round(random.truncGauss(4 + 10 * returner.composites.rushing, 10, -10, 109));
  if (random.next() < returner.composites.speed ** 3 * 0.06) raw += random.int(0, 109);
  const ahead = scrimmage + distance;
  const returned = Math.min(ahead, Math.max(0, raw));
  log.addSeconds(returned / 8);
  log.add({ eventName: 'puntReturn', possessionTeamId: defense.team, main: returner, eventYards: returned });
  if (returned === ahead) log.add({ eventName: 'touchdown', possessionTeamId: defense.team, main: returner });
  else endCarry(context, log, { carrier: returner, offense: defense, defense: offense, stopsClock: false });
  return log.finish(state.clockSecondsRemaining);
}
