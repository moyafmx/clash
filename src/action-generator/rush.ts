// Runs and kneels.
import { at, fatigue, longSnapper, type RatedPlayer } from '../personnel.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction, pick, redZoneFactor } from './action.ts';
import { fumble, fumbleChance } from './fumble.ts';
import { endCarry, safety } from './tackle.ts';

/** The Clock keeps running after 85% of runs; the rest end out of bounds. */
const RUN_CLOCK_RUNNING = 0.85;
const WR_MEDIUM_BREAKAWAY = 0.35;
const QB_KEEPER_MULTIPLIER = 0.4;
const LONG_BREAKAWAY = 0.01;
const RB_CARRY_POWER = 4;
const RB_MEDIUM_BREAKAWAY = 0.14;
const RB_YARDS = { base: 2.65, deviation: 4.5, maximum: 20 };
const DEFAULT_YARDS = { base: 3, deviation: 6, maximum: 15 };

function wrRunEligibility(context: ActionContext): number {
  const receivers = context.offense.lineup.get('WR') ?? [];
  const best = receivers.reduce((rating, wr) => Math.max(rating, wr.composites.rushing), 0);
  return Math.min(0.18, Math.max(0.035, 0.083 + 1.6 * (best - 0.34)));
}

// Keep the WR group's combined odds and let the original pick break ties.
function wrSpecialist(context: ActionContext, selected: RatedPlayer): RatedPlayer {
  const score = (wr: RatedPlayer) => wr.composites.rushing * fatigue(context.energy(wr.player.playerId));
  let best = selected;
  for (const wr of context.offense.lineup.get('WR') ?? []) {
    if (wr.player.position === 'WR' && score(wr) > score(best)) best = wr;
  }
  return best;
}

function qbRunEligibility(yardsToGoal: number): number {
  if (yardsToGoal === 1) return 0.9;
  if (yardsToGoal <= 5) return 0.35;
  if (yardsToGoal <= 10) return 0.4;
  if (yardsToGoal <= 20) return 0.32;
  return 0.17;
}

// Redistribute only the RBs' combined weight, keeping fatigue linear and QB and WR odds unchanged.
function rbCarryMultiplier(context: ActionContext, yardsToGoal: number) {
  const backs = context.offense.lineup.get('RB')?.filter(back => back.player.position === 'RB');
  if (!backs || backs.length < 2) return undefined;

  // Inside the 10, only the highest-rated backs share the carry, with fatigue breaking ties.
  const best = yardsToGoal <= 10 ? Math.max(...backs.map(back => back.composites.rushing)) : undefined;
  // pick already supplies one power of rushing.
  const extra = (back: RatedPlayer) =>
    best === undefined ? back.composites.rushing ** (RB_CARRY_POWER - 1) : Number(back.composites.rushing === best);
  let original = 0;
  let adjusted = 0;
  for (const back of backs) {
    const weight = back.composites.rushing * fatigue(context.energy(back.player.playerId));
    original += weight;
    adjusted += weight * extra(back);
  }
  if (adjusted === 0) return undefined;
  return (player: RatedPlayer) => (backs.includes(player) ? (extra(player) * original) / adjusted : 1);
}

/**
 * A handoff, QB keeper, or scramble. The runner is picked by rushing composite and fatigue from the RBs, plus the
 * QB based on field position or WRs based on rushing ability. Mean yards follow the runner and the offense's run blocking against the
 * defense's run stopping.
 */
export function generateRush(
  context: ActionContext,
  state: GameStateValues,
  options: { scramble?: boolean } = {},
): GeneratedAction {
  const { random, offense } = context;
  const log = new ActionLog();
  const team = offense.team;
  const quarterback = at(offense.lineup, 'QB');
  const roll = random.next();
  const qbEligibility = context.conversion ? 0.85 : qbRunEligibility(state.yardsToGoal);
  const positions = options.scramble
    ? (['QB'] as const)
    : roll < qbEligibility
      ? (['RB', 'QB'] as const)
      : !context.conversion && roll < qbEligibility + wrRunEligibility(context)
        ? (['RB', 'WR'] as const)
        : (['RB'] as const);
  const multiplier = options.scramble || context.conversion ? undefined : rbCarryMultiplier(context, state.yardsToGoal);
  const selected = pick(context, offense, { rating: 'rushing', positions, multiplier });
  const runner =
    positions[1] === 'WR' && selected.player.position === 'WR' ? wrSpecialist(context, selected) : selected;

  log.add({ eventName: 'snap', possessionTeamId: team, main: quarterback, related: longSnapper(offense.lineup) });
  if (options.scramble) log.add({ eventName: 'dropback', possessionTeamId: team, main: quarterback });
  else if (runner !== quarterback)
    log.add({ eventName: 'handoff', possessionTeamId: team, main: runner, related: quarterback });

  const rbRun = !context.conversion && runner.player.position === 'RB';
  const { base, deviation, maximum } = rbRun ? RB_YARDS : DEFAULT_YARDS;
  const rushModifier = options.scramble ? 3 : runner === quarterback ? QB_KEEPER_MULTIPLIER : 1;
  const meanYards =
    Math.min(
      maximum,
      Math.max(
        -5,
        (rushModifier * base * 0.5 * (runner.composites.rushing + context.onFieldRatings.runBlocking)) /
          context.onFieldRatings.runStopping,
      ),
    ) * redZoneFactor(state.yardsToGoal);
  let raw = Math.round(random.truncGauss(meanYards, deviation, -5, maximum));
  const breakaway = random.next();
  if (breakaway < LONG_BREAKAWAY) raw += random.int(0, 109);
  else if (
    rbRun &&
    raw >= 6 &&
    raw <= 9 &&
    state.yardsToGoal >= 16 &&
    breakaway < LONG_BREAKAWAY + RB_MEDIUM_BREAKAWAY
  ) {
    // Favor the short end of 16–39 yards to match the NFL mean of 22 for these gains.
    raw = Math.min(random.int(16, 39), random.int(16, 39), random.int(16, 48));
  } else if (
    !context.conversion &&
    runner.player.position === 'WR' &&
    raw >= 5 &&
    state.yardsToGoal >= 16 &&
    breakaway < LONG_BREAKAWAY + WR_MEDIUM_BREAKAWAY
  ) {
    raw = random.int(12, 26);
  }
  // Fewer tackles for loss.
  if (raw < 0) raw += random.int(0, 5);
  const ownGoal = -(100 - state.yardsToGoal);
  const yards = Math.max(ownGoal, Math.min(state.yardsToGoal, raw));
  log.addSeconds(random.int(2, 4) + Math.abs(yards) / 10);
  log.add({ eventName: 'run', possessionTeamId: team, main: runner, eventYards: yards });

  finishCarry(context, log, { carrier: runner, yards, state, kind: 'rush', clockRunning: RUN_CLOCK_RUNNING });
  return log.finish(state.clockSecondsRemaining);
}

/**
 * Seconds of a kneel with the Clock running, inclusive ranges. The action takes 1 to 2. Then the kneeling Team lets
 * the 40-second play clock, which starts when the Play ends (NFLRB 4-6), run down and snaps with 0 to 1 second left.
 */
export const KNEEL_SECONDS = { action: [1, 2], untilSnap: [39, 40] } as const;

/**
 * The QB takes a knee for one or two yards. The between-Play runoff takes the seconds before the next snap.
 */
export function generateKneel(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense } = context;
  const room = 100 - state.yardsToGoal - 1;
  if (room < 1) throw new RangeError('A kneel needs room before the own goal line');
  const log = new ActionLog();
  const quarterback = at(offense.lineup, 'QB');
  log.add({
    eventName: 'snap',
    possessionTeamId: offense.team,
    main: quarterback,
    related: longSnapper(offense.lineup),
  });
  log.add({
    eventName: 'kneel',
    possessionTeamId: offense.team,
    main: quarterback,
    eventYards: -Math.min(room, random.int(1, 2)),
  });
  log.addSeconds(random.int(...KNEEL_SECONDS.action));
  return log.finish(state.clockSecondsRemaining);
}

/**
 * Ends a scrimmage carry that gained `yards`, in this order: a touchdown at the goal line, a safety in the own end
 * zone, a fumble, or a tackle that stops the Clock `1 - clockRunning` of the time.
 */
export function finishCarry(
  context: ActionContext,
  log: ActionLog,
  carry: {
    kind: 'rush' | 'reception';
    carrier: RatedPlayer;
    yards: number;
    state: GameStateValues;
    clockRunning: number;
  },
): void {
  const { random, offense, defense } = context;
  const { carrier, yards, state } = carry;
  const rbRush = carrier.player.position === 'RB' && carry.kind === 'rush';
  const wideout = carrier.player.position === 'WR';
  const rate = rbRush ? 0.64 : wideout ? 0.85 : 1;
  if (yards === state.yardsToGoal) log.add({ eventName: 'touchdown', possessionTeamId: offense.team, main: carrier });
  else if (yards === -(100 - state.yardsToGoal)) safety(context, log, carrier);
  else if (random.next() < fumbleChance(context, carrier) * rate)
    fumble(context, log, carrier, state.yardsToGoal - yards, { lossProbability: rbRush ? 0.6 : wideout ? 0.565 : 0.5 });
  else
    endCarry(context, log, {
      carrier,
      carrying: offense,
      tackling: defense,
      yardsFromScrimmage: yards,
      stopsClock: random.next() >= carry.clockRunning,
    });
}
