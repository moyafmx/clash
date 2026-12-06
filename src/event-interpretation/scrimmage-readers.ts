import type { PlayerId, PlayerInvolvement, TeamId } from '../football-entities.ts';
import { type EventFacts, expectShape } from './shape.ts';

type ScrimmagePlayers = PlayerInvolvement & { mainPlayerId: PlayerId };

/** A completion to a teammate or a sack by the defense, both from a dropback; a sack never gains yards. */
export function readCompletionOrSack(
  action: Pick<EventFacts, 'eventName' | 'relatedPlayerId' | 'relatedPlayerTeamId'> & { eventYards: number },
  {
    dropback,
    quarterback,
    offense,
    defense,
  }: { dropback: boolean; quarterback: PlayerId; offense: TeamId; defense: TeamId },
) {
  const relatedTeam = action.eventName === 'passComplete' ? offense : defense;
  if (
    !dropback ||
    action.relatedPlayerId === null ||
    action.relatedPlayerTeamId !== relatedTeam ||
    (action.eventName === 'sack' && action.eventYards > 0)
  )
    throw new RangeError('Invalid completion or sack');
  return { mainPlayerId: quarterback, relatedPlayerId: action.relatedPlayerId, relatedPlayerTeamId: relatedTeam };
}

export function readSnapOpening<T extends EventFacts>(events: readonly T[], offense: TeamId) {
  const [snap] = events;
  expectShape(
    snap,
    { name: 'snap', main: 'present', related: 'present', relatedTeam: offense, yards: null },
    'Scrimmage requires a Snap to the QB',
  );
  const quarterback = snap.mainPlayerId;
  const opening = events[1];
  let carrier = quarterback;
  let participants: ScrimmagePlayers = { mainPlayerId: quarterback, relatedPlayerId: null, relatedPlayerTeamId: null };
  let index = 1;
  if (opening?.eventName === 'handoff') {
    expectShape(
      opening,
      { main: 'present', related: quarterback, relatedTeam: offense, yards: null },
      'Invalid handoff',
    );
    carrier = opening.mainPlayerId;
    participants = { mainPlayerId: carrier, relatedPlayerId: quarterback, relatedPlayerTeamId: offense };
    index++;
  } else if (opening?.eventName === 'dropback') {
    expectShape(opening, { main: quarterback, related: null, yards: null }, 'Invalid dropback');
    index++;
  }
  return { quarterback, center: snap.relatedPlayerId, opening, carrier, participants, index };
}

/** An optional assist, then a tackle, a push or step out of bounds, or a touchdown by the carrier. */
export function readTackleEnding<T extends EventFacts>(
  events: readonly T[],
  start: number,
  carrier: PlayerId,
  defense: TeamId,
) {
  let index = start;
  const assist = events[index]?.eventName === 'tackleAssist' ? events[index++] : undefined;
  const ending = events[index++];
  if (
    !ending ||
    (ending.eventName !== 'tackleInbounds' &&
      ending.eventName !== 'playerOutbounds' &&
      ending.eventName !== 'touchdown') ||
    ending.mainPlayerId !== carrier ||
    (ending.eventName === 'tackleInbounds' && ending.relatedPlayerTeamId !== defense) ||
    (ending.eventName === 'touchdown' && ending.relatedPlayerId !== null) ||
    (ending.relatedPlayerId !== null && ending.relatedPlayerTeamId !== defense)
  )
    throw new RangeError('Invalid scrimmage ending');
  if (ending.eventYards !== null) throw new RangeError('Scrimmage ending cannot carry Event Yards');
  if (assist && ending.relatedPlayerId === null) throw new RangeError('Assist requires a named tackle');
  if (
    assist &&
    (assist.mainPlayerId !== carrier ||
      assist.relatedPlayerTeamId !== defense ||
      assist.eventYards !== null ||
      ending.relatedPlayerId === assist.relatedPlayerId)
  )
    throw new RangeError('Invalid tackle assist');
  return {
    ending: ending as T & { eventName: 'tackleInbounds' | 'playerOutbounds' | 'touchdown' },
    assist,
    index,
  };
}
