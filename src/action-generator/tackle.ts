// Tackles, run-out-of-bounds endings, and safeties, ported from GameSim's doTackle and doSafety.
import type { DepthPosition, RatedPlayer } from '../personnel.ts';
import { type ActionContext, type ActionLog, pick, type Side } from './action.ts';

/** GameSim biases the tackler's position by how far past the line the carrier got. */
function tacklerPositions(context: ActionContext, yardsFromScrimmage: number | undefined) {
  if (yardsFromScrimmage === undefined) return undefined;
  const r = context.random.next();
  let positions: DepthPosition[] | undefined;
  if (yardsFromScrimmage < 2) positions = r < 0.4 ? ['DL', 'LB'] : undefined;
  else if (yardsFromScrimmage < 7) positions = r < 0.2 ? ['LB'] : r < 0.4 ? ['LB', 'S'] : undefined;
  else if (yardsFromScrimmage < 15) positions = r < 0.3 ? ['LB', 'S'] : r < 0.95 ? ['LB', 'S', 'CB'] : undefined;
  else positions = r < 0.3 ? ['S'] : r < 0.9 ? ['S', 'CB'] : ['S', 'CB', 'LB'];
  return positions;
}

/**
 * Ends a carry with a named tackle, or out of bounds when the Clock would stop. GameSim credits no tackler 10% of the
 * time; Clash names one on every tackle, so that roll only leaves an out-of-bounds exit unforced. One tackle in four
 * draws a second tackler, recorded as a `tackleAssist` when the two differ.
 */
export function endCarry(
  context: ActionContext,
  log: ActionLog,
  carry: { carrier: RatedPlayer; carrying: Side; tackling: Side; yardsFromScrimmage?: number; stopsClock: boolean },
): void {
  const { random } = context;
  const credited = random.next() < 0.9;
  const positions = tacklerPositions(context, carry.yardsFromScrimmage);
  const options = { rating: 'tackling' as const, positions, power: 1.5 };
  const assisted = random.next() < 0.25;
  const tackler = pick(context, carry.tackling, options);
  const assistant = assisted ? pick(context, carry.tackling, options) : undefined;
  const team = carry.carrying.team;
  if (carry.stopsClock && !credited) {
    log.add({ eventName: 'playerOutbounds', possessionTeamId: team, main: carry.carrier });
    return;
  }
  if (assistant && assistant !== tackler)
    log.add({ eventName: 'tackleAssist', possessionTeamId: team, main: carry.carrier, related: assistant });
  log.add({
    eventName: carry.stopsClock ? 'playerOutbounds' : 'tackleInbounds',
    possessionTeamId: team,
    main: carry.carrier,
    related: tackler,
  });
}

/** A carrier downed in his own end zone. GameSim credits a pass rusher or run stopper with the safety. */
export function safety(context: ActionContext, log: ActionLog, carrier: RatedPlayer): void {
  const rating = context.random.next() < 0.5 ? 'passRushing' : 'runStopping';
  const tackler = pick(context, context.defense, { rating });
  const team = context.offense.team;
  log.add({ eventName: 'tackleInbounds', possessionTeamId: team, main: carrier, related: tackler });
  log.add({ eventName: 'safety', possessionTeamId: team, main: carrier });
}

/** Ends a return: a touchdown when it covered the `ahead` yards to the goal, else a tackle that never stops the Clock. */
export function endReturn(
  context: ActionContext,
  log: ActionLog,
  returned: { returner: RatedPlayer; yards: number; ahead: number },
): void {
  const { returner } = returned;
  if (returned.yards === returned.ahead)
    log.add({ eventName: 'touchdown', possessionTeamId: context.defense.team, main: returner });
  else
    endCarry(context, log, {
      carrier: returner,
      carrying: context.defense,
      tackling: context.offense,
      stopsClock: false,
    });
}
