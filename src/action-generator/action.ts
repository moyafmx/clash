// Shared pieces of the Action Generator: the Play's context, weighted Player picks, and the Event log.
import type { PlayerId, TeamId } from '../football-entities.ts';
import {
  type CompositeName,
  type DepthPosition,
  fatigue,
  type Lineup,
  type RatedPlayer,
  type TeamRatings,
} from '../personnel.ts';
import type { Random } from '../random.ts';
import type { ActionEvent } from '../rulebook/types.ts';

/** Inside the 20 the field compresses: the mean gain of a run or pass scales by this factor. */
const RED_ZONE_YARDS = 0.7;
export const redZoneFactor = (yardsToGoal: number) => (yardsToGoal <= 20 ? RED_ZONE_YARDS : 1);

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
  /** On-Field Ratings: the offense's from its Players on Field, and the defense's from its own. */
  onFieldRatings: TeamRatings;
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

/** A Player's composite as his fatigue leaves it. */
export const effectiveRating = (context: ActionContext, rated: RatedPlayer, composite: CompositeName): number =>
  rated.composites[composite] * fatigue(context.energy(rated.player.playerId));

/** A Player on the field, weighted by a composite and fatigue raised to `power`, or uniformly without a composite. */
export function pick(
  context: ActionContext,
  side: Side,
  options: {
    rating?: CompositeName;
    positions?: readonly DepthPosition[];
    power?: number;
    equalWrShare?: number;
    multiplier?: (player: RatedPlayer) => number;
  } = {},
): RatedPlayer {
  const { rating, positions, power = 1 } = options;
  const players = positions
    ? positions.flatMap(position => side.lineup.get(position) ?? [])
    : [...side.lineup.values()].flat();
  // Falls back to everyone when the listed positions are not on the field.
  const pool = players.length ? players : [...side.lineup.values()].flat();
  if (rating === undefined) return context.random.choice(pool);
  const weight = (rated: RatedPlayer) =>
    effectiveRating(context, rated, rating) ** power * (options.multiplier?.(rated) ?? 1);
  const share = options.equalWrShare;
  if (!share) return context.random.choice(pool, weight);

  // Redistribute within the WR group without changing its total weight.
  const receivers = pool.filter(rated => rated.player.position === 'WR');
  if (receivers.length < 2) return context.random.choice(pool, weight);
  const mean = receivers.reduce((sum, rated) => sum + weight(rated), 0) / receivers.length;
  return context.random.choice(pool, rated =>
    rated.player.position === 'WR' ? weight(rated) * (1 - share) + mean * share : weight(rated),
  );
}

/** Numbers the Events of one action in order. */
export function numbered(events: readonly ActionEvent[]): ActionEvent[] {
  return events.map((event, index) => ({
    ...event,
    eventId: index + 1,
    eventOrder: index + 1,
    isPlayStart: index === 0,
    isPlayEnd: index === events.length - 1,
  }));
}

type Step = Pick<ActionEvent, 'eventName' | 'possessionTeamId'> & {
  main?: RatedPlayer;
  related?: RatedPlayer;
  eventYards?: number | null;
  eventDetails?: ActionEvent['eventDetails'];
};

/** The Events of one action in order, with play time added as it goes. */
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
    return {
      elapsedClockSeconds: Math.min(Math.round(this.#seconds), clockSecondsRemaining),
      events: numbered(
        this.#steps.map(step => ({
          eventId: 0,
          eventOrder: 0,
          eventName: step.eventName,
          isPlayStart: false,
          isPlayEnd: false,
          isRecorded: true,
          eventDetails: step.eventDetails ?? null,
          // Rounding a small loss gives -0, which JSON and DuckDB store as 0.
          eventYards: step.eventYards == null ? null : step.eventYards + 0,
          possessionTeamId: step.possessionTeamId,
          mainPlayerId: step.main?.player.playerId ?? null,
          relatedPlayerId: step.related?.player.playerId ?? null,
          relatedPlayerTeamId: step.related?.player.teamId ?? null,
        })),
      ),
    };
  }
}
