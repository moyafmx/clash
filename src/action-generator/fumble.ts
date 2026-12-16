// Fumbles after a carry.
import type { RatedPlayer } from '../personnel.ts';
import { bound } from '../random.ts';
import { type ActionContext, type ActionLog, pick } from './action.ts';
import { endCarry } from './tackle.ts';

/** The league-average tackling composite, used to scale fumble odds by the defense's tackling. */
const AVERAGE_TACKLING = 0.56;

interface FumbleTuning {
  /** Scales the carry's base fumble chance. */
  rate: number;
  /** The chance the other Team recovers. */
  lost: number;
}
/** Fumble tuning by the carrier's position, with `other` for every other position. */
export type FumbleTable = Partial<Record<RatedPlayer['player']['position'], FumbleTuning>> & { other: FumbleTuning };
export const fumbleTuning = (table: FumbleTable, carrier: RatedPlayer): FumbleTuning =>
  table[carrier.player.position] ?? table.other;

const EVEN_ODDS: FumbleTuning = { rate: 1, lost: 0.5 };
const WR_CARRY: FumbleTuning = { rate: 0.85, lost: 0.565 };
/** Scrimmage carries by kind. */
export const CARRY_FUMBLES: Record<'rush' | 'reception', FumbleTable> = {
  rush: { RB: { rate: 0.64, lost: 0.6 }, WR: WR_CARRY, other: EVEN_ODDS },
  reception: { WR: WR_CARRY, other: EVEN_ODDS },
};

export function fumbleChance(context: ActionContext, carrier: RatedPlayer): number {
  if (context.conversion) return 0;
  return 0.0125 * (1.5 - carrier.composites.ballSecurity) * (context.onFieldRatings.tackling / AVERAGE_TACKLING) ** 2;
}

/** A kick returner fumbles `yardsToGoal` from the kicking Team's goal. The context's offense is the kicking Team. */
export function returnFumble(
  context: ActionContext,
  log: ActionLog,
  returner: RatedPlayer,
  yardsToGoal: number,
  lossProbability: number,
): void {
  fumble({ ...context, offense: context.defense, defense: context.offense }, log, returner, yardsToGoal, {
    lossProbability,
  });
}

/**
 * The carrier fumbles at `yardsToGoal`, the spot in the offense's direction; `eventYards` is the loss to the spot for a
 * fumble on the dropback. Either Team recovers with even odds by default and moves the ball by a random draw, with a rare long
 * return. The recoverer never fumbles again, and movement into the recovering Team's own end zone, which would be a
 * safety or touchback, stops one yard short.
 */
export function fumble(
  context: ActionContext,
  log: ActionLog,
  carrier: RatedPlayer,
  yardsToGoal: number,
  options: { eventYards?: number; lossProbability?: number } = {},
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
  const lost = random.next() > 1 - (options.lossProbability ?? EVEN_ODDS.lost);
  const recovering = lost ? defense : offense;
  const recoverer = pick(context, recovering);
  let movement = Math.round(random.truncGauss(2, 6, -5, 15));
  if (random.next() < (lost ? 0.01 : 0.0001)) movement += random.int(0, 109);
  // Distances to the goal the recovering Team attacks and to the one it defends.
  const ahead = lost ? 100 - yardsToGoal : yardsToGoal;
  const behind = 100 - ahead;
  movement = bound(movement, -(behind - 1), ahead);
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
