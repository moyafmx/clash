// Runs and kneels, ported from GameSim's doRun and doKneel.
import { at, longSnapper, type RatedPlayer } from '../personnel.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction, pick } from './action.ts';
import { fumble, fumbleChance } from './fumble.ts';
import { endCarry, safety } from './tackle.ts';

/** GameSim keeps the Clock running after 85% of runs; the rest end out of bounds. */
const RUN_CLOCK_RUNNING = 0.85;

/**
 * A handoff, QB keeper, or scramble. GameSim picks the runner by rushing composite and fatigue from the RBs, plus the
 * QB half the time and a WR 7% of the time. Mean yards follow the runner and the offense's run blocking against the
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
  const positions = options.scramble
    ? (['QB'] as const)
    : roll < 0.5
      ? (['RB', 'QB'] as const)
      : roll < 0.57
        ? (['RB', 'WR'] as const)
        : (['RB'] as const);
  const runner = pick(context, offense, { rating: 'rushing', positions });

  log.add({ eventName: 'snap', possessionTeamId: team, main: quarterback, related: longSnapper(offense.lineup) });
  if (options.scramble) log.add({ eventName: 'dropback', possessionTeamId: team, main: quarterback });
  else if (runner !== quarterback)
    log.add({ eventName: 'handoff', possessionTeamId: team, main: runner, related: quarterback });

  const scrambleModifier = options.scramble ? 3 : 1;
  const meanYards = Math.min(
    15,
    Math.max(
      -5,
      (scrambleModifier * 3.5 * 0.5 * (runner.composites.rushing + context.onFieldRatings.runBlocking)) /
        context.onFieldRatings.runStopping,
    ),
  );
  let raw = Math.round(random.truncGauss(meanYards, 6, -5, 15));
  if (random.next() < 0.01) raw += random.int(0, 109);
  // Fewer tackles for loss.
  if (raw < 0) raw += random.int(0, 5);
  const ownGoal = -(100 - state.yardsToGoal);
  const yards = Math.max(ownGoal, Math.min(state.yardsToGoal, raw));
  log.addSeconds(random.int(2, 4) + Math.abs(yards) / 10);
  log.add({ eventName: 'run', possessionTeamId: team, main: runner, eventYards: yards });

  finishCarry(context, log, { carrier: runner, yards, state, clockRunning: RUN_CLOCK_RUNNING });
  return log.finish(state.clockSecondsRemaining);
}

/**
 * The QB takes a knee for one or two yards. GameSim's kneel also uses the 40 or so seconds before the next snap; in
 * Clash the between-Play runoff takes that time.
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
  log.addSeconds(random.int(1, 2));
  return log.finish(state.clockSecondsRemaining);
}

/**
 * Ends a scrimmage carry that gained `yards`, in GameSim's order: a touchdown at the goal line, a safety in the own end
 * zone, a fumble, or a tackle that stops the Clock `1 - clockRunning` of the time.
 */
export function finishCarry(
  context: ActionContext,
  log: ActionLog,
  carry: { carrier: RatedPlayer; yards: number; state: GameStateValues; clockRunning: number },
): void {
  const { random, offense, defense } = context;
  const { carrier, yards, state } = carry;
  if (yards === state.yardsToGoal) log.add({ eventName: 'touchdown', possessionTeamId: offense.team, main: carrier });
  else if (yards === -(100 - state.yardsToGoal)) safety(context, log, carrier);
  else if (random.next() < fumbleChance(context, carrier)) fumble(context, log, carrier, state.yardsToGoal - yards);
  else
    endCarry(context, log, {
      carrier,
      carrying: offense,
      tackling: defense,
      yardsFromScrimmage: yards,
      stopsClock: random.next() >= carry.clockRunning,
    });
}
