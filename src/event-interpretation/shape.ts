import type { ActionDetails, Event, PlayerId, TeamId } from '../football-entities.ts';

export type EventFacts = ActionDetails & Pick<Event, 'eventName' | 'eventDetails' | 'eventYards' | 'isRecorded'>;

export interface RecordedAction<T extends EventFacts> {
  events: readonly T[];
  possessionTeamId: TeamId;
  opposingTeamId: TeamId;
}

/** What an Event must carry in one slot: `'present'` for any non-null value, `null` for none, else exactly that value. */
type Expected<V> = V | null | 'present';
interface EventShape {
  name?: string;
  main?: Expected<PlayerId>;
  related?: Expected<PlayerId>;
  relatedTeam?: Expected<TeamId>;
  yards?: Expected<number>;
}
type Narrowed<S extends EventShape> = (S extends { main: infer M }
  ? { mainPlayerId: M extends null ? null : PlayerId }
  : unknown) &
  (S extends { related: infer R } ? { relatedPlayerId: R extends null ? null : PlayerId } : unknown) &
  (S extends { relatedTeam: infer R } ? { relatedPlayerTeamId: R extends null ? null : TeamId } : unknown) &
  (S extends { yards: infer Y } ? { eventYards: Y extends null ? null : number } : unknown);

function slotMatches(actual: unknown, expected: unknown) {
  return expected === undefined || (expected === 'present' ? actual !== null : actual === expected);
}

/** Throws unless the Event exists and every slot named in `shape` matches; omitted slots are unchecked. */
export function expectShape<T extends EventFacts, const S extends EventShape>(
  event: T | undefined,
  shape: S,
  message: string,
): asserts event is T & Narrowed<S> {
  if (
    !event ||
    (shape.name !== undefined && event.eventName !== shape.name) ||
    !slotMatches(event.mainPlayerId, shape.main) ||
    !slotMatches(event.relatedPlayerId, shape.related) ||
    !slotMatches(event.relatedPlayerTeamId, shape.relatedTeam) ||
    !slotMatches(event.eventYards, shape.yards)
  )
    throw new RangeError(message);
}

export function checkPossession({ events, possessionTeamId }: RecordedAction<EventFacts>) {
  const wrongTeam = events.find(event => event.possessionTeamId !== possessionTeamId);
  if (wrongTeam) throw new RangeError(`${wrongTeam.eventName} has incorrect pre-Event possession`);
}
