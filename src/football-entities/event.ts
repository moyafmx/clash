import { type InjuryType, isInjuryType } from '../injuries.ts';
import type { EnforcementSpot, FoulName } from '../penalties.ts';
import { foulNames, isEnforcementSpot, isFoulName } from '../penalties.ts';
import { type ActionDetails, isPlayId, type PlayId, parseActionDetails, parseDistance } from './play.ts';
import { type GameIdentity, isInteger, isRecord, parseGameIdentity } from './shared.ts';

export type EventId = number & { readonly __brand: 'EventId' };
export type ActionEventName = string & { readonly __brand: 'ActionEventName' };
export type EventName =
  | ActionEventName
  | 'kickFirstTouch'
  | 'timeout'
  | 'flag'
  | 'penaltyAccepted'
  | 'penaltyDeclined'
  | 'penaltiesOffset'
  | 'injury';
type EventIdentity = GameIdentity & {
  playId: PlayId;
  eventId: EventId;
  eventOrder: number;
  isPlayStart: boolean;
  isPlayEnd: boolean;
};
type NoEventPlayers = { mainPlayerId: null; relatedPlayerId: null; relatedPlayerTeamId: null };
export type Event = ActionDetails &
  EventIdentity &
  (
    | { eventName: ActionEventName; eventDetails: null; isRecorded: boolean; eventYards: number | null }
    | (NoEventPlayers & {
        eventName: 'kickFirstTouch';
        eventDetails: 'landingZone' | null;
        isRecorded: true;
        eventYards: null;
        isPlayStart: false;
        isPlayEnd: false;
      })
    | (NoEventPlayers & {
        eventName: 'timeout';
        eventDetails: 'possessionTeam' | 'opponent';
        isRecorded: true;
        eventYards: null;
      })
    | { eventName: 'flag'; eventDetails: FoulName; isRecorded: true; eventYards: number | null }
    | {
        eventName: 'injury';
        eventDetails: InjuryType;
        isRecorded: true;
        eventYards: null;
        isPlayStart: false;
        isPlayEnd: true;
      }
    | (NoEventPlayers & {
        eventName: 'penaltyAccepted';
        eventDetails: EnforcementSpot;
        isRecorded: true;
        eventYards: number;
      })
    | (NoEventPlayers & {
        eventName: 'penaltyDeclined' | 'penaltiesOffset';
        eventDetails: null;
        isRecorded: true;
        eventYards: null;
      })
  );
function isEventId(value: unknown): value is EventId {
  return isInteger(value, 1);
}
function isActionEventName(value: unknown): value is ActionEventName {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 60 &&
    /^[a-z][A-Za-z0-9]*$/.test(value) &&
    !['timeout', 'kickFirstTouch', 'flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset', 'injury'].includes(
      value,
    )
  );
}
export function parseEvent(value: unknown): Event {
  if (
    !isRecord(value) ||
    !isPlayId(value.playId) ||
    !isEventId(value.eventId) ||
    !isInteger(value.eventOrder, 1) ||
    typeof value.isPlayStart !== 'boolean' ||
    typeof value.isPlayEnd !== 'boolean' ||
    typeof value.isRecorded !== 'boolean' ||
    (value.eventDetails !== null && typeof value.eventDetails !== 'string') ||
    typeof value.eventName !== 'string'
  )
    throw new TypeError('Invalid Event');
  const eventName = value.eventName.trim();
  const players = parseActionDetails(value);
  const eventYards = parseDistance(value.eventYards);
  const common = {
    ...parseGameIdentity(value),
    playId: value.playId,
    eventId: value.eventId,
    eventOrder: value.eventOrder,
    isPlayStart: value.isPlayStart,
    isPlayEnd: value.isPlayEnd,
    ...players,
  };
  if (eventName === 'kickFirstTouch') {
    if (
      (value.eventDetails !== 'landingZone' && value.eventDetails !== null) ||
      eventYards !== null ||
      !value.isRecorded ||
      value.isPlayStart ||
      value.isPlayEnd ||
      players.mainPlayerId !== null ||
      players.relatedPlayerId !== null
    )
      throw new TypeError('Invalid kickFirstTouch');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName,
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards: null,
      isPlayStart: false,
      isPlayEnd: false,
    };
  }
  if (eventName === 'flag') {
    if (!isFoulName(value.eventDetails) || !value.isRecorded) throw new TypeError('Invalid flag');
    if (foulNames[value.eventDetails] === 'player') {
      if (
        (players.mainPlayerId === null) === (players.relatedPlayerId === null) ||
        (players.relatedPlayerId !== null && players.relatedPlayerTeamId === players.possessionTeamId)
      )
        throw new TypeError('Player foul requires exactly one fouler on the appropriate Team');
    } else if (players.mainPlayerId !== null || players.relatedPlayerId !== null) {
      throw new TypeError('Team foul cannot name a Player');
    }
    return { ...common, eventName: 'flag', eventDetails: value.eventDetails, isRecorded: true, eventYards };
  }
  if (eventName === 'injury') {
    // The hurt Player is the Main Player on the Possession Team, else the Related Player on the other Team.
    if (
      !isInjuryType(value.eventDetails) ||
      eventYards !== null ||
      !value.isRecorded ||
      value.isPlayStart ||
      !value.isPlayEnd ||
      (players.mainPlayerId === null) === (players.relatedPlayerId === null) ||
      (players.relatedPlayerId !== null && players.relatedPlayerTeamId === players.possessionTeamId)
    )
      throw new TypeError('Invalid injury');
    return {
      ...common,
      eventName,
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards: null,
      isPlayStart: false,
      isPlayEnd: true,
    };
  }
  if (eventName === 'penaltyAccepted') {
    if (
      !isEnforcementSpot(value.eventDetails) ||
      eventYards === null ||
      !value.isRecorded ||
      players.mainPlayerId !== null ||
      players.relatedPlayerId !== null
    )
      throw new TypeError('Invalid accepted penalty');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName: 'penaltyAccepted',
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards,
    };
  }
  if (eventName === 'timeout') {
    if (
      (value.eventDetails !== 'possessionTeam' && value.eventDetails !== 'opponent') ||
      !value.isRecorded ||
      eventYards !== null ||
      players.mainPlayerId !== null ||
      players.relatedPlayerId !== null
    )
      throw new TypeError('Invalid Timeout');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName,
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards: null,
    };
  }
  if (value.eventDetails !== null) throw new TypeError('Event Details is not allowed on this Event');
  if (eventName === 'penaltyDeclined' || eventName === 'penaltiesOffset') {
    if (!value.isRecorded || eventYards !== null || players.mainPlayerId !== null || players.relatedPlayerId !== null)
      throw new TypeError('Invalid penalty outcome');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName,
      eventDetails: null,
      isRecorded: true,
      eventYards: null,
    };
  }
  if (!isActionEventName(eventName)) throw new TypeError('Invalid Event Name');
  return { ...common, eventName, eventDetails: null, isRecorded: value.isRecorded, eventYards };
}

/**
 * The Events the Rulebook adjudicates: every Event but injuries. An injury ends its Play, so the Event before it
 * becomes the Play End.
 */
export function withoutInjuries<
  T extends {
    eventName: string;
    eventOrder: number;
    isPlayEnd: boolean;
    leagueId?: string;
    gameId?: string;
    playId?: number;
  },
>(events: readonly T[]): T[] {
  // One action's Events carry no identity; stored Events are keyed by League, Game, and Play.
  const key = (event: T, order: number) => `${event.leagueId}:${event.gameId}:${event.playId}:${order}`;
  const ends = new Set(
    events.filter(event => event.eventName === 'injury').map(event => key(event, event.eventOrder - 1)),
  );
  if (!ends.size) return [...events];
  return events
    .filter(event => event.eventName !== 'injury')
    .map(event => (ends.has(key(event, event.eventOrder)) ? ({ ...event, isPlayEnd: true } as T) : event));
}
