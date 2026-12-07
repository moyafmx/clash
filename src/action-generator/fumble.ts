// Fumbles after a carry, ported from GameSim's probFumble and doFumble.
import type { RatedPlayer } from '../personnel.ts';
import { type ActionContext, type ActionLog, pick } from './ball.ts';
import { endCarry } from './tackle.ts';

/** GameSim's league-average tackling composite, used to scale fumble odds by the defense's tackling. */
const AVERAGE_TACKLING = 0.56;

export function fumbleChance(context: ActionContext, carrier: RatedPlayer): number {
  if (context.conversion) return 0;
  return 0.0125 * (1.5 - carrier.composites.ballSecurity) * (context.ratings.tackling / AVERAGE_TACKLING) ** 2;
}

/**
 * The carrier fumbles at `yardsToGoal`, the spot in the offense's direction; `eventYards` is the loss to the spot for a
 * fumble on the dropback. Either Team recovers with even odds and
 * moves the ball by GameSim's draw. Clash leaves out three rare GameSim outcomes: a second fumble by the recoverer
 * (about 1 in 100 recoveries), and movement into the recovering Team's own end zone, which Clash excludes as a
 * safety or touchback after a recovery; that movement stops one yard short.
 */
export function fumble(
  context: ActionContext,
  log: ActionLog,
  carrier: RatedPlayer,
  yardsToGoal: number,
  options: { eventYards?: number } = {},
): void {
  const { random, offense, defense } = context;
  const forcer = pick(context, defense, { rating: 'tackling' });
  log.add({
    eventName: 'fumble',
    possessionTeamId: offense.team,
    main: carrier,
    related: forcer,
    eventYards: options.eventYards ?? null,
  });
  const lost = random.next() > 0.5;
  const recovering = lost ? defense : offense;
  const recoverer = pick(context, recovering);
  let movement = Math.round(random.truncGauss(2, 6, -5, 15));
  if (random.next() < (lost ? 0.01 : 0.0001)) movement += random.int(0, 109);
  // Distances to the goal the recovering Team attacks and to the one it defends.
  const ahead = lost ? 100 - yardsToGoal : yardsToGoal;
  const behind = 100 - ahead;
  movement = Math.max(Math.min(movement, ahead), -(behind - 1));
  log.addSeconds(Math.abs(movement) / 6);
  if (lost) {
    log.add({ eventName: 'fumbleLost', possessionTeamId: offense.team, related: recoverer });
    log.add({ eventName: 'possessionChange', possessionTeamId: offense.team, related: recoverer });
    log.add({ eventName: 'fumbleReturn', possessionTeamId: defense.team, main: recoverer, eventYards: movement });
  } else
    log.add({ eventName: 'fumbleRecovered', possessionTeamId: offense.team, related: recoverer, eventYards: movement });
  if (movement === ahead) {
    log.add({ eventName: 'touchdown', possessionTeamId: recovering.team, main: recoverer });
    return;
  }
  // After a lost fumble the Clock stops anyway; an own recovery goes out of bounds 5% of the time.
  endCarry(context, log, {
    carrier: recoverer,
    carrying: recovering,
    tackling: lost ? offense : defense,
    stopsClock: !lost && random.next() < 0.05,
  });
}
