// Shared pieces of the Action Generator: the Play's context, weighted Player picks, and the Event log.
import type { PlayerId, TeamId } from '../football-entities.ts';
import type { CompositeName, DepthPosition, Lineup, RatedPlayer, TeamRatings } from '../personnel.ts';
import type { Random } from '../random.ts';
import type { ActionEvent } from '../rulebook/types.ts';

export interface Side {
  team: TeamId;
  lineup: Lineup;
}

export interface ActionContext {
  random: Random;
  /** A Player's energy, from 0 (exhausted) to 1 (rested). */
  energy: (playerId: PlayerId) => number;
  offense: Side;
  defense: Side;
  /** The offense's ratings from its Players on Field, and the defense's from its own. */
  ratings: TeamRatings;
  /** A Two Point Conversion, which excludes fumbles. */
  conversion?: boolean;
}

export interface GeneratedAction {
  events: ActionEvent[];
  /** Whole Clock seconds the action used. */
  elapsedClockSeconds: number;
  /** With two flags, the accepted one's position in `events`. */
  acceptedFlagIndex?: number;
}

/** GameSim's fatigue: a rested Player plays at full strength, a tired one less, never below 0.05. */
export const fatigue = (energy: number) => Math.min(1, energy + 0.05);

/** A Player on the field, weighted by a composite and fatigue raised to `power`, or uniformly without a composite. */
export function pick(
  context: ActionContext,
  side: Side,
  options: { rating?: CompositeName; positions?: readonly DepthPosition[]; power?: number } = {},
): RatedPlayer {
  const { rating, positions, power = 1 } = options;
  const players = positions
    ? positions.flatMap(position => side.lineup.get(position) ?? [])
    : [...side.lineup.values()].flat();
  // GameSim falls back to everyone when the listed positions are not on the field.
  const pool = players.length ? players : [...side.lineup.values()].flat();
  if (rating === undefined) return context.random.choice(pool);
  return context.random.choice(
    pool,
    rated => (rated.composites[rating] * fatigue(context.energy(rated.player.playerId))) ** power,
  );
}

type Step = Pick<ActionEvent, 'eventName' | 'possessionTeamId'> & {
  main?: RatedPlayer;
  related?: RatedPlayer;
  eventYards?: number | null;
  eventDetails?: ActionEvent['eventDetails'];
};

/** The Events of one action in order, with GameSim's play time added as it goes. */
export class ActionLog {
  readonly #steps: Step[] = [];
  #seconds = 0;

  add(step: Step): void {
    this.#steps.push(step);
  }

  addSeconds(seconds: number): void {
    this.#seconds += seconds;
  }

  finish(clockSecondsRemaining: number): GeneratedAction {
    const steps = this.#steps;
    return {
      elapsedClockSeconds: Math.min(Math.round(this.#seconds), clockSecondsRemaining),
      events: steps.map(
        (step, index) =>
          ({
            eventId: index + 1,
            eventOrder: index + 1,
            eventName: step.eventName,
            isPlayStart: index === 0,
            isPlayEnd: index === steps.length - 1,
            isRecorded: true,
            eventDetails: step.eventDetails ?? null,
            // Rounding a small loss gives -0, which JSON and DuckDB store as 0.
            eventYards: step.eventYards == null ? null : step.eventYards + 0,
            possessionTeamId: step.possessionTeamId,
            mainPlayerId: step.main?.player.playerId ?? null,
            relatedPlayerId: step.related?.player.playerId ?? null,
            relatedPlayerTeamId: step.related?.player.teamId ?? null,
          }) as ActionEvent,
      ),
    };
  }
}
