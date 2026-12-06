import type { ActionDetails, Event, PlayerId, PlayerInvolvement, TeamId } from './football-entities.ts';

type EventFacts = ActionDetails & Pick<Event, 'eventName' | 'eventDetails' | 'eventYards' | 'isRecorded'>;

interface ActionContext<T extends EventFacts> {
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
function expectShape<T extends EventFacts, const S extends EventShape>(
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

function checkPossession({ events, possessionTeamId }: ActionContext<EventFacts>) {
  const wrongTeam = events.find(event => event.possessionTeamId !== possessionTeamId);
  if (wrongTeam) throw new RangeError(`${wrongTeam.eventName} has incorrect pre-Event possession`);
}

/** Rulebook-generated regulation boundary Events, in the only order they may close a Play. */
export const boundaryEventNames = [
  'twoMinuteWarning',
  'endOfPeriod',
  'halftime',
  'endOfRegulation',
  'endOfGame',
] as const;
export type BoundaryEventName = (typeof boundaryEventNames)[number];
export const isBoundaryEventName = (name: string): name is BoundaryEventName =>
  (boundaryEventNames as readonly string[]).includes(name);

/**
 * Separates the bookkeeping suffix that closes a Play from its football and penalty Events. Boundary Events are recorded,
 * carry no Players, details, or Event Yards, and never count as movement, possession, or scoring. At most a Two-Minute
 * Warning followed by one Period closing: End of Period, Halftime, or End of Regulation, which End of Game may follow.
 */
export function splitBoundaryEvents<T extends EventFacts>(events: readonly T[]): { play: T[]; boundary: T[] } {
  const start = events.findIndex(event => isBoundaryEventName(event.eventName));
  if (start < 0) return { play: [...events], boundary: [] };
  const play = events.slice(0, start);
  const boundary = events.slice(start);
  const names: string[] = boundary.map(event => event.eventName);
  for (const event of boundary) {
    if (!isBoundaryEventName(event.eventName)) throw new RangeError('Boundary Events must end their Play');
    if (
      !event.isRecorded ||
      event.mainPlayerId !== null ||
      event.relatedPlayerId !== null ||
      event.relatedPlayerTeamId !== null ||
      event.eventDetails !== null ||
      event.eventYards !== null
    )
      throw new RangeError(`${event.eventName} is recorded with no Players, details, or Event Yards`);
  }
  const closing = names.filter(name => name !== 'twoMinuteWarning');
  if (
    !play.length ||
    names.filter(name => name === 'twoMinuteWarning').length > 1 ||
    (names.includes('twoMinuteWarning') && names[0] !== 'twoMinuteWarning') ||
    closing.length > 2 ||
    (closing.length === 2 && (closing[0] !== 'endOfRegulation' || closing[1] !== 'endOfGame')) ||
    (closing.length === 1 && closing[0] === 'endOfGame')
  )
    throw new RangeError(`Unexpected boundary Event order: ${names.join(', ')}`);
  return { play, boundary };
}

type ScrimmagePlayers = PlayerInvolvement & { mainPlayerId: PlayerId };

type TryInterpretation<T extends EventFacts> = PlayerInvolvement & {
  events: readonly T[];
  possessionTeamId: TeamId;
  snapperId: PlayerId;
} & (
    | {
        playType: 'extraPoint';
        kickerId: PlayerId;
        result: 'good' | 'missed' | 'blocked';
        points: 0 | 1;
      }
    | {
        playType: 'twoPointConversion';
        quarterback: PlayerId;
        result: 'good' | 'failed';
        ending: 'twoPointConversionGood' | 'tackleInbounds' | 'playerOutbounds' | 'passIncomplete' | 'interception';
        movement: number;
        points: 0 | 2;
      }
  );

/**
 * A Try is identified by its context, not its Events: a Two Point Conversion reuses scrimmage openings.
 * Every Try keeps the scoring Team's possession; an interception only fails the attempt.
 */
export function interpretTry<T extends EventFacts>(
  context: ActionContext<T> & { tryType: 'extraPoint' | 'twoPointConversion'; initialYardsToGoal?: number },
): TryInterpretation<T> {
  const { events, possessionTeamId: offense, opposingTeamId: defense } = context;
  checkPossession(context);
  if (context.tryType === 'twoPointConversion') return interpretTwoPointConversion(context);
  const [snap, kick, result] = events;
  expectShape(
    snap,
    { name: 'snap', main: 'present', related: 'present', relatedTeam: offense, yards: null },
    'snap requires related Player on the kicking Team',
  );
  expectShape(
    kick,
    { name: 'extraPointKick', main: 'present', related: null },
    'Expected extraPointKick by the kicker',
  );
  if (kick.eventYards !== null) throw new RangeError('extraPointKick has incorrect Event Yards');
  const kicker = kick.mainPlayerId;
  const blocked = result?.eventName === 'extraPointBlocked';
  if (
    (result?.eventName !== 'extraPointGood' && result?.eventName !== 'extraPointMissed' && !blocked) ||
    result.mainPlayerId !== kicker ||
    (blocked
      ? result.relatedPlayerId === null || result.relatedPlayerTeamId !== defense
      : result.relatedPlayerId !== null)
  )
    throw new RangeError('Expected an Extra Point result by the kicker');
  if (result.eventYards !== null) throw new RangeError(`${result.eventName} has incorrect Event Yards`);
  if (events.length !== 3) throw new RangeError('Unexpected trailing Event');
  return {
    playType: 'extraPoint',
    events,
    possessionTeamId: offense,
    snapperId: snap.relatedPlayerId,
    kickerId: kicker,
    mainPlayerId: kicker,
    ...(blocked && result.relatedPlayerId !== null
      ? { relatedPlayerId: result.relatedPlayerId, relatedPlayerTeamId: defense }
      : { relatedPlayerId: null, relatedPlayerTeamId: null }),
    result: blocked ? 'blocked' : result.eventName === 'extraPointGood' ? 'good' : 'missed',
    points: result.eventName === 'extraPointGood' && result.isRecorded ? 1 : 0,
  };
}

/** A completion to a teammate or a sack by the defense, both from a dropback; a sack never gains yards. */
function readCompletionOrSack(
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

function interpretTwoPointConversion<T extends EventFacts>(
  context: ActionContext<T> & { initialYardsToGoal?: number },
): TryInterpretation<T> {
  const { events, possessionTeamId: offense, opposingTeamId: defense, initialYardsToGoal } = context;
  if (events.some(event => event.eventName === 'fumble' || event.eventName.startsWith('fumble')))
    throw new RangeError('Two Point Conversion cannot record a fumble');
  const {
    quarterback,
    center,
    carrier: openingCarrier,
    participants: openingPlayers,
    index: afterOpening,
  } = readSnapOpening(events, offense);
  let index = afterOpening;
  let carrier = openingCarrier;
  let participants = openingPlayers;
  const dropback = events[index - 1]?.eventName === 'dropback';
  const action = events[index++];
  if (!action || action.mainPlayerId !== carrier) throw new RangeError('Missing conversion action');
  const common = {
    events,
    possessionTeamId: offense,
    snapperId: center,
    quarterback,
    playType: 'twoPointConversion' as const,
  };
  const failure = (
    ending: 'passIncomplete' | 'interception' | 'tackleInbounds' | 'playerOutbounds',
    movement: number,
  ) => {
    const failed = events[index];
    if (
      failed?.eventName !== 'twoPointConversionFailed' ||
      failed.mainPlayerId !== null ||
      failed.relatedPlayerId !== null ||
      failed.eventYards !== null ||
      index + 1 !== events.length
    )
      throw new RangeError('Expected twoPointConversionFailed as the final Event');
    return { ...common, ...participants, result: 'failed' as const, ending, movement, points: 0 as const };
  };
  if (action.eventName === 'passIncomplete') {
    if (!dropback || (action.relatedPlayerId !== null && action.relatedPlayerTeamId !== offense))
      throw new RangeError('Invalid incomplete Pass');
    if (action.relatedPlayerId !== null)
      participants = {
        mainPlayerId: quarterback,
        relatedPlayerId: action.relatedPlayerId,
        relatedPlayerTeamId: offense,
      };
    return failure('passIncomplete', 0);
  }
  expectShape(action, { yards: 'present' }, `${action.eventName} requires movement Event Yards`);
  if (action.eventName === 'interception') {
    if (!dropback || action.relatedPlayerId === null || action.relatedPlayerTeamId !== defense)
      throw new RangeError('Invalid interception');
    participants = { mainPlayerId: quarterback, relatedPlayerId: action.relatedPlayerId, relatedPlayerTeamId: defense };
    return failure('interception', 0);
  }
  if (action.eventName === 'passComplete' || action.eventName === 'sack') {
    participants = readCompletionOrSack(action, { dropback, quarterback, offense, defense });
    if (action.eventName === 'passComplete') carrier = participants.relatedPlayerId;
  } else if (action.eventName !== 'run' || action.relatedPlayerId !== null)
    throw new RangeError('Expected a supported conversion action');
  const movement = action.isRecorded ? action.eventYards : 0;

  const result = events[index];
  if (result?.eventName === 'twoPointConversionGood') {
    if (action.eventName === 'sack') throw new RangeError('Sack requires inbounds tackle');
    expectShape(result, { main: carrier, related: null, yards: null }, 'twoPointConversionGood requires the scorer');
    if (index + 1 !== events.length) throw new RangeError('Unexpected trailing Event');
    if (initialYardsToGoal !== undefined && action.isRecorded && action.eventYards < initialYardsToGoal)
      throw new RangeError('A successful conversion must reach the goal line');
    return {
      ...common,
      ...participants,
      result: 'good',
      ending: 'twoPointConversionGood',
      movement,
      points: result.isRecorded ? 2 : 0,
    };
  }
  const stop = readTackleEnding(events, index, carrier, defense);
  if (stop.ending.eventName === 'touchdown') throw new RangeError('Conversion cannot record touchdown');
  if (action.eventName === 'sack' && stop.ending.eventName !== 'tackleInbounds')
    throw new RangeError('Sack requires inbounds tackle');
  if (initialYardsToGoal !== undefined && action.isRecorded && action.eventYards >= initialYardsToGoal)
    throw new RangeError('A stopped conversion must end short of the goal line');
  index = stop.index;
  return failure(stop.ending.eventName, movement);
}

export type ActionEnding =
  | 'kneel'
  | 'passIncomplete'
  | 'tackleInbounds'
  | 'playerOutbounds'
  | 'touchdown'
  | 'safety'
  | 'touchback'
  | 'recoveryTackle'
  | 'fairCatch'
  | 'puntDowned'
  | 'puntOutbounds'
  | 'blocked'
  | 'fieldGoalGood'
  | 'fieldGoalMissed'
  | 'continues';

export type ActionEntry = 'snap' | 'continuation' | 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal';

/** One Play record's share of an action: the original Play, or a continuation Fumble after a lost return fumble. */
export type ActionGroup<T extends EventFacts> = PlayerInvolvement & {
  playType: 'rush' | 'pass' | 'interception' | 'fumble' | 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal';
  events: readonly T[];
  possessionTeamId: TeamId;
  /** Effective movement in this group's starting Team direction; a touchback's Yard Gain uses the award instead. */
  yardGain: number;
  ending: ActionEnding;
  touchback: boolean;
};

/** Kick facts that the Events alone establish; the Rulebook turns them into awards. */
export interface KickFacts {
  kickerId: PlayerId;
  snapperId: PlayerId | null;
  /** Kickoff only: a historical Kickoff may lack the first-touch Event. */
  firstTouch?: 'unknown' | 'landingZone' | 'outsideLandingZone';
  /** A missed Field Goal return starts at the receiving Team's goal line (Clash convention). */
  returnFromGoalLine: boolean;
}

export interface ActionInterpretation<T extends EventFacts> {
  groups: readonly [ActionGroup<T>, ...ActionGroup<T>[]];
  possessionTeamId: TeamId;
  quarterback: PlayerId | null;
  center: PlayerId | null;
  kick?: KickFacts;
  /** Effective movement in the starting Team's direction across every group. */
  movement: number;
  endingPossessionTeamId: TeamId;
  /** Effective changes of possession during the action. */
  possessionChanges: number;
  ending: ActionEnding;
  score: { kind: 'touchdown' | 'safety' | 'fieldGoal'; teamId: TeamId } | null;
}

function readSnapOpening<T extends EventFacts>(events: readonly T[], offense: TeamId) {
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
function readTackleEnding<T extends EventFacts>(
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

/**
 * Interprets one completed action, or a stored continuation Fumble, as consecutive Play groups.
 * A lost fumble by a returner closes the current group and starts a continuation Fumble at that fumble (ADR-0004).
 * `openEnd` lets a stored row stop after return movement when its continuation or enforcement row follows.
 */
export function interpretAction<T extends EventFacts>(
  context: ActionContext<T> & {
    startingPlayType?: 'rush' | 'pass';
    initialYardsToGoal?: number;
    entry?: ActionEntry;
    openEnd?: boolean;
  },
): ActionInterpretation<T> {
  const {
    events,
    possessionTeamId: start,
    opposingTeamId,
    startingPlayType,
    entry = 'snap',
    openEnd = false,
  } = context;
  const initialYardsToGoal = entry === 'continuation' ? undefined : context.initialYardsToGoal;
  /** Field-position origin in the starting Team's direction; a missed Field Goal return resets it to the goal line. */
  let origin = initialYardsToGoal;
  let kick: KickFacts | undefined;
  const other = (team: TeamId) => (team === start ? opposingTeamId : start);
  let index = 0;
  let historical = start;
  let effective = start;
  let actionMovement = 0;
  let possessionChanges = 0;
  let score: ActionInterpretation<T>['score'] = null;
  const groups: ActionGroup<T>[] = [];
  const noRelatedPlayer = { relatedPlayerId: null, relatedPlayerTeamId: null };

  interface OpenGroup {
    from: number;
    team: TeamId;
    movement: number;
    fumbles: number;
    inReturn: boolean;
    continuation: boolean;
    kick: boolean;
    playType: ActionGroup<T>['playType'];
    participants: PlayerInvolvement;
    turnover?: { playType: 'interception' | 'fumble'; players: PlayerInvolvement };
    touchback: boolean;
  }
  let group: OpenGroup = {
    from: 0,
    team: start,
    movement: 0,
    fumbles: 0,
    inReturn: false,
    continuation: entry === 'continuation',
    kick: entry !== 'snap' && entry !== 'continuation',
    playType: entry === 'snap' || entry === 'continuation' ? 'rush' : entry,
    participants: { mainPlayerId: null, ...noRelatedPlayer },
    touchback: false,
  };

  function verify(event: T | undefined, name?: string): T {
    if (!event || (name !== undefined && event.eventName !== name)) throw new RangeError(`Expected ${name}`);
    if (event.possessionTeamId !== historical)
      throw new RangeError(`${event.eventName} has incorrect pre-Event possession`);
    return event;
  }
  const take = (name: string) => verify(events[index++], name);
  function move(event: T) {
    if (event.eventYards === null) throw new RangeError(`${event.eventName} requires movement Event Yards`);
    if (!event.isRecorded) return;
    group.movement += (event.possessionTeamId === group.team ? 1 : -1) * event.eventYards;
    actionMovement += (event.possessionTeamId === start ? 1 : -1) * event.eventYards;
  }
  function changePossession(recoverer: PlayerId | null) {
    const change = take('possessionChange');
    expectShape(
      change,
      { main: null, related: recoverer, yards: null },
      'Incorrect possessionChange Players or Event Yards',
    );
    if (recoverer !== null && change.relatedPlayerTeamId !== other(historical))
      throw new RangeError('possessionChange must name the gaining Player');
    historical = other(historical);
    if (change.isRecorded) {
      effective = other(effective);
      possessionChanges++;
    }
    return change;
  }
  function turnover(event: T, value: OpenGroup['turnover']) {
    if (event.isRecorded && !group.turnover && !group.kick) group.turnover = value;
  }
  function close(ending: ActionEnding) {
    const { from, team, continuation, turnover: lost } = group;
    groups.push({
      playType: continuation ? 'fumble' : (lost?.playType ?? group.playType),
      events: events.slice(from, index),
      possessionTeamId: team,
      ...(lost?.players ?? group.participants),
      yardGain: group.movement,
      ending,
      touchback: group.touchback,
    });
  }
  function scoreTouchdown(event: T) {
    if (event.isRecorded) score = { kind: 'touchdown', teamId: effective };
  }
  /** The goal-line bounds for own-recovery movement, from the starting Team's spot. */
  function checkRecoveryReach({ scoring }: { scoring: boolean }) {
    if (origin === undefined) return;
    const remaining = historical === start ? origin - actionMovement : 100 - origin + actionMovement;
    if (remaining <= 0 ? remaining !== 0 || !scoring : scoring)
      throw new RangeError('Recovery movement must end at the goal line exactly when scoring');
    if (remaining >= 100) throw new RangeError('Own-recovery safeties are excluded');
  }
  function ending(carrier: PlayerId) {
    const from = index;
    const stop = readTackleEnding(events, index, carrier, other(historical));
    for (let at = from; at < stop.index; at++) verify(events[at]);
    index = stop.index;
    if (stop.ending.eventName === 'touchdown') scoreTouchdown(stop.ending);
    return stop.ending;
  }
  /** After return movement: a split, an own-recovered fumble, or an ending. */
  function afterReturn(returner: PlayerId, interception?: T) {
    if (index === events.length && openEnd) return close('continues');
    if (events[index]?.eventName === 'fumble') {
      if (events[index + 1]?.eventName === 'fumbleLost') return split(returner);
      return recoverFumble(returner, 'return');
    }
    if (interception && events[index]?.eventName === 'touchback') return interceptionTouchback(returner, interception);
    const stop = ending(returner);
    if (interception && stop.eventName === 'tackleInbounds' && events[index]?.eventName === 'touchback')
      return interceptionTouchback(returner, interception);
    close(stop.eventName);
  }
  function interceptionTouchback(interceptor: PlayerId, returned: T) {
    if (returned.eventYards !== 0) throw new RangeError('interceptionReturn has incorrect Event Yards');
    const touchback = take('touchback');
    expectShape(
      touchback,
      { main: interceptor, related: null, yards: null },
      'Interception touchback must name the interceptor',
    );
    group.touchback = touchback.isRecorded;
    close('touchback');
  }
  function split(returner: PlayerId) {
    close('continues');
    group = {
      from: index,
      team: historical,
      movement: 0,
      fumbles: 0,
      inReturn: false,
      continuation: true,
      kick: false,
      playType: 'fumble',
      participants: { mainPlayerId: returner, ...noRelatedPlayer },
      touchback: false,
    };
    recoverFumble(returner, 'original');
  }

  function recoverFumble(carrier: PlayerId, mode: 'original' | 'return') {
    if (++group.fumbles > 2) throw new RangeError('At most two fumbles are allowed');
    const loss = take('fumble');
    if (
      loss.mainPlayerId !== carrier ||
      (loss.relatedPlayerId !== null && loss.relatedPlayerTeamId !== other(historical))
    )
      throw new RangeError('Incorrect Main/Related Player assignment');
    if (events[index - 2]?.eventName === 'dropback') {
      if (loss.eventYards === null || loss.eventYards < -10 || loss.eventYards > -2)
        throw new RangeError('Direct dropback fumble requires a loss of two through ten yards');
      move(loss);
    } else if (loss.eventYards !== null) throw new RangeError('fumble has incorrect Event Yards');
    const original = mode === 'original' && !group.continuation;
    if (group.continuation && events[index]?.eventName !== 'fumbleLost' && group.fumbles === 1)
      throw new RangeError('Continuation Fumble requires a lost fumble');
    if (events[index]?.eventName === 'possessionChange' && original) {
      const change = changePossession(null);
      turnover(change, { playType: 'fumble', players: { mainPlayerId: carrier, ...noRelatedPlayer } });
      const touchback = take('touchback');
      expectShape(touchback, { main: null, related: null, yards: null }, 'Unrecovered fumble touchback has no Players');
      group.touchback = touchback.isRecorded;
      return close('touchback');
    }
    const recovery = events[index];
    if (recovery?.eventName === 'fumbleRecovered') {
      take('fumbleRecovered');
      expectShape(
        recovery,
        { main: null, related: 'present', relatedTeam: historical },
        'Own recovery must name a recoverer on the fumbling Team',
      );
      const recoverer = recovery.relatedPlayerId;
      if (recovery.eventYards === null) throw new RangeError('Own recovery requires signed Event Yards');
      move(recovery);
      const scoring = events[index]?.eventName === 'touchdown';
      if (recovery.eventYards < 0 && scoring) throw new RangeError('Backward recovery movement cannot score directly');
      if (recovery.isRecorded) checkRecoveryReach({ scoring: scoring });
      if (index === events.length && openEnd && group.inReturn) return close('continues');
      if (events[index]?.eventName === 'fumble') {
        if (group.inReturn && events[index + 1]?.eventName === 'fumbleLost') return split(recoverer);
        return recoverFumble(recoverer, 'return');
      }
      const next = events[index];
      if (recovery.eventYards === 0 && next?.eventName === 'tackleInbounds' && next.mainPlayerId === null) {
        const tackle = take('tackleInbounds');
        expectShape(tackle, { related: null, yards: null }, 'A recovery tackle has no Players or Event Yards');
        return close('recoveryTackle');
      }
      return close(ending(recoverer).eventName);
    }
    if (recovery?.eventName !== 'fumbleLost') throw new RangeError('Expected fumble recovery');
    take('fumbleLost');
    expectShape(
      recovery,
      { main: null, related: 'present', relatedTeam: other(historical), yards: null },
      'A lost fumble must name an opposing recoverer',
    );
    const recoverer = recovery.relatedPlayerId;
    turnover(recovery, {
      playType: 'fumble',
      players: { mainPlayerId: carrier, relatedPlayerId: recoverer, relatedPlayerTeamId: other(historical) },
    });
    changePossession(recoverer);
    if (original && events[index]?.eventName === 'touchback') {
      const touchback = take('touchback');
      expectShape(
        touchback,
        { main: recoverer, related: null, yards: null },
        'Recovered fumble touchback must name the recoverer',
      );
      group.touchback = touchback.isRecorded;
      return close('touchback');
    }
    if (mode !== 'original') {
      const tackle = take('tackleInbounds');
      expectShape(
        tackle,
        { main: null, related: null, yards: null },
        'A recovery tackle has no Players or Event Yards',
      );
      return close('recoveryTackle');
    }
    const returned = take('fumbleReturn');
    expectShape(returned, { main: recoverer, related: null }, 'fumbleReturn must name the recoverer');
    move(returned);
    group.inReturn = true;
    afterReturn(recoverer);
  }

  function noPlayers(event: T) {
    expectShape(event, { main: null, related: null, yards: null }, `${event.eventName} has no Players or Event Yards`);
  }
  /** Free kicks and scrimmage kicks with their documented outcomes; returns reuse the scrimmage return readers. */
  function readKick(kind: 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal') {
    if (kind === 'kickoff' || kind === 'onsideKick') return readFreeKick(kind);
    const snap = take('snap');
    expectShape(
      snap,
      { main: 'present', related: 'present', relatedTeam: start, yards: null },
      'snap requires related Player on the kicking Team',
    );
    const kickName = kind === 'punt' ? 'punt' : 'fieldGoalKick';
    const kicked = take(kickName);
    expectShape(kicked, { main: 'present', related: null }, `${kickName} must name the kicker`);
    const kicker = kicked.mainPlayerId;
    if (kind === 'punt' && snap.mainPlayerId !== kicker) throw new RangeError('Punter must receive the Snap');
    kick = { kickerId: kicker, snapperId: snap.relatedPlayerId, returnFromGoalLine: false };
    group.participants = { mainPlayerId: kicker, ...noRelatedPlayer };
    const blockName = kind === 'punt' ? 'puntBlocked' : 'fieldGoalBlocked';
    if (events[index]?.eventName === blockName) {
      // The receiving Team takes the ball at the punter's or holder's depth, never behind the kicking Team's 1.
      const depth = kind === 'punt' ? 15 : 7;
      const spot = initialYardsToGoal === undefined ? undefined : -Math.min(depth, 99 - initialYardsToGoal);
      if (
        kicked.eventYards === null ||
        kicked.eventYards > 0 ||
        kicked.eventYards < -depth ||
        (spot !== undefined && kicked.isRecorded && kicked.eventYards !== spot)
      )
        throw new RangeError(
          `Blocked ${kind} must end ${depth} yards behind the line or at the kicking Team's 1-yard line`,
        );
      move(kicked);
      const block = take(blockName);
      expectShape(
        block,
        { main: kicker, related: 'present', relatedTeam: opposingTeamId, yards: null },
        `${blockName} must name the kicker and an opposing blocker`,
      );
      group.participants = {
        mainPlayerId: kicker,
        relatedPlayerId: block.relatedPlayerId,
        relatedPlayerTeamId: opposingTeamId,
      };
      changePossession(null);
      return close('blocked');
    }
    if (kind === 'fieldGoal') {
      if (kicked.eventYards !== null) throw new RangeError('fieldGoalKick has incorrect Event Yards');
      const result = events[index];
      if (result?.eventName !== 'fieldGoalGood' && result?.eventName !== 'fieldGoalMissed')
        throw new RangeError('Expected a Field Goal result');
      take(result.eventName);
      expectShape(result, { main: kicker, related: null, yards: null }, `${result.eventName} must name the kicker`);
      if (result.eventName === 'fieldGoalGood') {
        if (result.isRecorded) score = { kind: 'fieldGoal', teamId: start };
        return close('fieldGoalGood');
      }
      if (events[index]?.eventName !== 'possessionChange') return close('fieldGoalMissed');
      const returner = events[index]?.relatedPlayerId ?? null;
      if (returner === null) throw new RangeError('possessionChange must name the gaining Player');
      changePossession(returner);
      // Clash starts every missed Field Goal return at the receiving Team's goal line.
      origin = actionMovement;
      kick.returnFromGoalLine = true;
      return readReturn('fieldGoalReturn', returner);
    }
    if (kicked.eventYards === null) throw new RangeError('punt requires movement Event Yards');
    move(kicked);
    const outcome = events[index + 1];
    if (outcome?.eventName === 'touchback' || outcome?.eventName === 'puntOutbounds') {
      changePossession(null);
      take(outcome.eventName);
      expectShape(outcome, { main: null, related: kicker, yards: null }, `${outcome.eventName} must name the punter`);
      if (outcome.eventName === 'puntOutbounds') return close('puntOutbounds');
      if (initialYardsToGoal !== undefined && kicked.isRecorded && kicked.eventYards !== initialYardsToGoal)
        throw new RangeError('Punt touchback distance must end at the goal line');
      group.touchback = outcome.isRecorded;
      return close('touchback');
    }
    if (outcome?.eventName === 'puntDowned') {
      changePossession(null);
      take('puntDowned');
      expectShape(
        outcome,
        { main: null, related: 'present', relatedTeam: start, yards: null },
        'puntDowned must name the kicking Team Player',
      );
      group.participants = {
        mainPlayerId: kicker,
        relatedPlayerId: outcome.relatedPlayerId,
        relatedPlayerTeamId: start,
      };
      return close('puntDowned');
    }
    const receiver = events[index]?.relatedPlayerId ?? null;
    if (receiver === null) throw new RangeError('possessionChange must name the gaining Player');
    changePossession(receiver);
    group.participants = { mainPlayerId: kicker, relatedPlayerId: receiver, relatedPlayerTeamId: opposingTeamId };
    if (events[index]?.eventName === 'fairCatch') {
      const caught = take('fairCatch');
      expectShape(caught, { main: receiver, related: null, yards: null }, 'fairCatch must name the receiver');
      return close('fairCatch');
    }
    return readReturn('puntReturn', receiver);
  }
  function readReturn(name: string, returner: PlayerId) {
    const returned = take(name);
    if (returned.mainPlayerId !== returner || returned.relatedPlayerId !== null)
      throw new RangeError(`${name} must name the returner`);
    move(returned);
    group.inReturn = true;
    afterReturn(returner);
  }
  function readFreeKick(kind: 'kickoff' | 'onsideKick') {
    const kicking = kind === 'kickoff' ? opposingTeamId : start;
    const kicked = take(kind);
    expectShape(
      kicked,
      { main: null, related: 'present', relatedTeam: kicking, yards: 'present' },
      kind === 'kickoff'
        ? 'Kickoff requires the opposing kicker and kick travel'
        : 'Onside Kick requires its kicker and kick travel',
    );
    const kicker = kicked.relatedPlayerId;
    move(kicked);
    kick = { kickerId: kicker, snapperId: null, returnFromGoalLine: false };
    if (kind === 'onsideKick') {
      group.participants = { mainPlayerId: kicker, ...noRelatedPlayer };
      const kept = events[index]?.eventName === 'onsideKickSuccessful';
      const outcome = take(kept ? 'onsideKickSuccessful' : 'onsideKickFailed');
      const recoveringTeam = kept ? start : opposingTeamId;
      expectShape(
        outcome,
        { main: null, related: 'present', relatedTeam: recoveringTeam, yards: null },
        `${outcome.eventName} must name the recoverer`,
      );
      const recoverer = outcome.relatedPlayerId;
      if (recoverer !== kicker)
        group.participants = { mainPlayerId: kicker, relatedPlayerId: recoverer, relatedPlayerTeamId: recoveringTeam };
      if (kept) {
        noPlayers(take('tackleInbounds'));
        return close('recoveryTackle');
      }
      changePossession(recoverer);
      const returned = take('onsideKickReturn');
      expectShape(returned, { main: recoverer, related: null }, 'onsideKickReturn must name the recoverer');
      move(returned);
      return close(ending(recoverer).eventName);
    }
    group.participants = { mainPlayerId: null, relatedPlayerId: kicker, relatedPlayerTeamId: kicking };
    kick.firstTouch = 'unknown';
    if (events[index]?.eventName === 'kickFirstTouch') {
      const touch = take('kickFirstTouch');
      noPlayers(touch);
      kick.firstTouch = touch.eventDetails === 'landingZone' ? 'landingZone' : 'outsideLandingZone';
    }
    const next = events[index];
    if (next?.eventName === 'touchback') {
      take('touchback');
      expectShape(
        next,
        { main: null, related: kicker, yards: null },
        'Touchback must name the kicker and have null Event Yards',
      );
      group.touchback = next.isRecorded;
      return close('touchback');
    }
    if (next?.eventName === 'fairCatch') {
      take('fairCatch');
      expectShape(next, { main: 'present', related: null, yards: null }, 'fairCatch must name the receiver');
      group.participants = { mainPlayerId: next.mainPlayerId, relatedPlayerId: kicker, relatedPlayerTeamId: kicking };
      return close('fairCatch');
    }
    const returner = next?.mainPlayerId ?? null;
    if (next?.eventName !== 'kickoffReturn' || returner === null) throw new RangeError('Missing kickoff outcome');
    group.participants = { mainPlayerId: returner, relatedPlayerId: kicker, relatedPlayerTeamId: kicking };
    readReturn('kickoffReturn', returner);
  }

  if (entry === 'continuation') {
    const first = events[0];
    if (first?.eventName !== 'fumble' || first.mainPlayerId === null)
      throw new RangeError('Continuation Fumble must start with fumble');
    group.participants = { mainPlayerId: first.mainPlayerId, ...noRelatedPlayer };
    recoverFumble(first.mainPlayerId, 'original');
  } else if (entry !== 'snap') {
    readKick(entry);
  } else {
    const opened = readSnapOpening(events, start);
    const { quarterback: qb, opening } = opened;
    for (let at = 0; at < opened.index; at++) verify(events[at]);
    index = opened.index;
    let carrier = opened.carrier;
    group.participants = opened.participants;
    if (startingPlayType === 'pass' && opening?.eventName !== 'dropback')
      throw new RangeError('A Pass requires a dropback');
    const dropback = opening?.eventName === 'dropback';
    const candidate = events[index];
    if (!candidate || candidate.mainPlayerId !== carrier) throw new RangeError('Missing scrimmage movement or result');
    const action = verify(candidate);
    group.playType = dropback && action.eventName !== 'run' ? 'pass' : 'rush';
    if (group.playType === 'pass' && startingPlayType === 'rush') throw new RangeError('Invalid completion or sack');

    if (action.eventName === 'passIncomplete') {
      index++;
      if (
        !dropback ||
        (action.relatedPlayerId !== null && action.relatedPlayerTeamId !== start) ||
        index !== events.length
      )
        throw new RangeError('Invalid incomplete Pass');
      if (action.relatedPlayerId !== null)
        group.participants = { mainPlayerId: qb, relatedPlayerId: action.relatedPlayerId, relatedPlayerTeamId: start };
      close('passIncomplete');
    } else if (action.eventName === 'fumble') {
      if (!dropback) throw new RangeError('Expected a supported scrimmage action');
      recoverFumble(qb, 'original');
    } else if (action.eventName === 'kneel') {
      index++;
      if (
        action.relatedPlayerId !== null ||
        opening !== action ||
        index !== events.length ||
        (action.eventYards !== -1 && action.eventYards !== -2)
      )
        throw new RangeError('Invalid kneel');
      if (initialYardsToGoal !== undefined && initialYardsToGoal - action.eventYards >= 100)
        throw new RangeError('Kneel cannot reach the offense own goal line');
      move(action);
      close('kneel');
    } else if (action.eventName === 'interception') {
      index++;
      const interceptor = action.relatedPlayerId;
      if (!dropback || interceptor === null || action.relatedPlayerTeamId !== opposingTeamId)
        throw new RangeError('Invalid interception');
      if (action.eventYards === null) throw new RangeError('interception requires movement Event Yards');
      if (initialYardsToGoal !== undefined && action.isRecorded && action.eventYards > initialYardsToGoal)
        throw new RangeError('Interception distance cannot exceed the goal line');
      move(action);
      group.participants = { mainPlayerId: qb, relatedPlayerId: interceptor, relatedPlayerTeamId: opposingTeamId };
      turnover(action, { playType: 'interception', players: group.participants });
      changePossession(interceptor);
      const returned = take('interceptionReturn');
      if (returned.mainPlayerId !== interceptor || returned.relatedPlayerId !== null)
        throw new RangeError('interceptionReturn must name the interceptor');
      move(returned);
      group.inReturn = true;
      afterReturn(interceptor, returned);
    } else {
      index++;
      expectShape(action, { yards: 'present' }, 'Scrimmage movement requires Event Yards');
      if (action.eventName === 'run') {
        if (action.relatedPlayerId !== null) throw new RangeError('A run has no Related Player');
      } else if (action.eventName === 'passComplete' || action.eventName === 'sack') {
        group.participants = readCompletionOrSack(action, {
          dropback,
          quarterback: qb,
          offense: start,
          defense: opposingTeamId,
        });
        if (action.eventName === 'passComplete') carrier = group.participants.relatedPlayerId;
      } else throw new RangeError('Expected a supported scrimmage action');
      move(action);
      if (events[index]?.eventName === 'fumble') recoverFumble(carrier, 'original');
      else {
        const stop = ending(carrier);
        const safety = events[index]?.eventName === 'safety' ? take('safety') : undefined;
        if (index !== events.length) throw new RangeError('Invalid scrimmage ending');
        if (action.eventName === 'sack' && stop.eventName !== 'tackleInbounds')
          throw new RangeError('Sack requires inbounds tackle');
        if (
          safety &&
          (stop.eventName !== 'tackleInbounds' ||
            safety.mainPlayerId !== carrier ||
            safety.relatedPlayerId !== null ||
            safety.eventYards !== null)
        )
          throw new RangeError('Invalid safety ending');
        if (safety?.isRecorded) score = { kind: 'safety', teamId: other(start) };
        close(safety ? 'safety' : stop.eventName);
      }
    }
  }
  if (index !== events.length) throw new RangeError('Unexpected trailing Event');
  const [first, ...rest] = groups;
  if (!first) throw new RangeError('Missing scrimmage movement or result');
  const last = groups.at(-1) ?? first;
  const snap = entry === 'snap' ? events[0] : undefined;
  return {
    groups: [first, ...rest],
    possessionTeamId: start,
    quarterback: snap?.mainPlayerId ?? null,
    center: snap?.relatedPlayerId ?? null,
    ...(kick ? { kick } : {}),
    movement: actionMovement,
    endingPossessionTeamId: effective,
    possessionChanges,
    ending: last.ending,
    score,
  };
}

export const penaltyEventNames: ReadonlySet<string> = new Set([
  'flag',
  'penaltyAccepted',
  'penaltyDeclined',
  'penaltiesOffset',
]);

/** A flag's fouling Team: a named Player's Team, or the side an unnamed Team foul states. */
export function foulingTeam(
  flag: EventFacts & { eventDetails: unknown },
  opposingTeamOf: (team: TeamId) => TeamId,
): TeamId | undefined {
  if (flag.mainPlayerId !== null) return flag.possessionTeamId;
  if (flag.relatedPlayerId !== null) return flag.relatedPlayerTeamId ?? undefined;
  const name = String(flag.eventDetails);
  if (name.startsWith('offensive')) return flag.possessionTeamId;
  if (name.startsWith('defensive')) return opposingTeamOf(flag.possessionTeamId);
  return undefined;
}

/**
 * Accepted and declined outcomes do not link to flags. The accepted flag is the one whose fouling Team the signed
 * enforcement penalizes: negative yards penalize the acceptance Event's Possession Team, positive yards its opponent.
 * When both flags fit, only the caller's identified flag (its index in the ordered Events) resolves the association.
 */
export function associateAcceptedFlag<T extends EventFacts>({
  events,
  accepted,
  opposingTeamOf,
  acceptedFlagIndex,
}: {
  events: readonly T[];
  accepted: T;
  opposingTeamOf: (team: TeamId) => TeamId;
  acceptedFlagIndex?: number;
}): { flag: T; foulingTeamId: TeamId } | 'ambiguous' | undefined {
  const yards = accepted.eventYards ?? 0;
  const penalized = yards < 0 ? accepted.possessionTeamId : opposingTeamOf(accepted.possessionTeamId);
  // Spec Q9: a spot foul's flag carries the foul spot, which identifies it among the flags.
  const located =
    locatesFoul(accepted.eventDetails) && events.some(flag => flag.eventName === 'flag' && flag.eventYards !== null);
  const fits = events
    .map((flag, index) => ({ flag, index }))
    .filter(({ flag }) => flag.eventName === 'flag' && (!located || flag.eventYards !== null))
    .map(({ flag, index }) => ({ flag, index, team: foulingTeam(flag, opposingTeamOf) }))
    .filter(({ team }) => yards === 0 || team === undefined || team === penalized);
  if (acceptedFlagIndex !== undefined) {
    const chosen = fits.find(({ index }) => index === acceptedFlagIndex);
    if (!chosen) throw new RangeError('The identified accepted flag does not fit the enforcement');
    return { flag: chosen.flag, foulingTeamId: chosen.team ?? penalized };
  }
  if (fits.length > 1) return 'ambiguous';
  const [only] = fits;
  return only && { flag: only.flag, foulingTeamId: only.team ?? penalized };
}

interface PlayFacts {
  gameId: string;
  playId: number;
  playType: string;
}

/**
 * ADR-0004: a Penalty Play holding only penalty Events belongs to the action Play just before it when that action
 * leaves a flag unresolved, records cancelled Events, or is followed by a tack-on acceptance. Record validation groups
 * the two Plays as one foul group; the Rulebook produces the same boundary for a standing action.
 */
export function hasAttachedEnforcement<T extends EventFacts>({
  action,
  actionEvents,
  enforcement,
  enforcementEvents,
}: {
  action?: PlayFacts;
  actionEvents: readonly T[];
  enforcement?: PlayFacts;
  enforcementEvents: readonly T[];
}): boolean {
  if (
    !action ||
    !enforcement ||
    action.playType === 'penalty' ||
    enforcement.playType !== 'penalty' ||
    enforcement.gameId !== action.gameId ||
    enforcement.playId !== action.playId + 1 ||
    enforcementEvents.length === 0 ||
    enforcementEvents.some(e => !penaltyEventNames.has(e.eventName))
  )
    return false;
  const flags = actionEvents.filter(e => e.eventName === 'flag').length;
  const outcomes = actionEvents.filter(
    e => e.eventName === 'penaltyAccepted' || e.eventName === 'penaltyDeclined',
  ).length;
  const unresolved = flags > outcomes && !actionEvents.some(e => e.eventName === 'penaltiesOffset');
  return (
    unresolved ||
    actionEvents.some(e => !e.isRecorded) ||
    enforcementEvents.some(e => e.eventName === 'penaltyAccepted' && e.eventDetails === 'tackOn')
  );
}

/** Enforcement values that need the foul spot on the accepted flag (spec Q9). */
export const locatesFoul = (details: unknown): boolean => details === 'spotFoul' || details === 'kickEndOrFoulSpot';

/**
 * NFLRB 9-5-1-Item 4: a receiving-team foul during a Punt is enforced as if the receivers had the ball. It applies only
 * when the flag falls between the kick and the receivers' possession, and the receivers keep the ball for the rest of
 * the down. Returns the Punt Event.
 */
export function checkKickEndOrFoulSpot<T extends EventFacts>({
  events,
  flag,
  accepted,
  foulingTeamId,
  kickingTeamId,
}: {
  events: readonly T[];
  flag: T;
  accepted: T;
  foulingTeamId: TeamId;
  kickingTeamId: TeamId;
}): T {
  const fail = (reason: string): never => {
    throw new RangeError(`kickEndOrFoulSpot ${reason} (NFLRB 9-5-1-Item 4)`);
  };
  const kick = events.find(event => event.eventName === 'punt');
  if (!kick || kick.eventYards === null) return fail('applies only to a Punt');
  const receivers = accepted.possessionTeamId;
  if (receivers === kickingTeamId || foulingTeamId !== receivers)
    fail('requires a foul by the receiving Team, accepted with the receivers holding the ball');
  const changes = events.filter(event => event.eventName === 'possessionChange' && event.isRecorded);
  const taken = changes[0];
  if (!taken || changes.length !== 1) fail('requires the receivers to keep the ball for the rest of the down');
  const position = (event: T | undefined) => (event ? events.indexOf(event) : -1);
  if (!(position(kick) < position(flag) && position(flag) < position(taken))) fail('requires the foul during the kick');
  if (flag.eventYards === null || accepted.eventYards === null)
    fail('requires the foul spot on its flag Event Yards (spec Q9)');
  return kick;
}

/**
 * NFLRB 9-5-1-Item 4: enforcement from whichever of the end of the kick and the foul spot is worse for the receivers.
 * A foul in their end zone counts at their 20. Returns the receivers' Yards To Goal after enforcement.
 */
export function kickEndOrFoulSpotYardsToGoal<T extends EventFacts>({
  events,
  flag,
  accepted,
  foulingTeamId,
  actionStart,
}: {
  events: readonly T[];
  flag: T;
  accepted: T;
  foulingTeamId: TeamId;
  actionStart: { possessionTeamId: TeamId; yardsToGoal: number };
}): number {
  const kick = checkKickEndOrFoulSpot({
    events,
    flag,
    accepted,
    foulingTeamId,
    kickingTeamId: actionStart.possessionTeamId,
  });
  const receivers = accepted.possessionTeamId;
  const end = 100 - (actionStart.yardsToGoal - (kick.eventYards ?? 0));
  if (end <= 0 || end >= 100)
    throw new RangeError('kickEndOrFoulSpot requires the kick to end in the field of play (NFLRB 9-5-1-Item 4)');
  const flagStart =
    flag.possessionTeamId === actionStart.possessionTeamId ? actionStart.yardsToGoal : 100 - actionStart.yardsToGoal;
  const foulForFlag = flagStart - (flag.eventYards ?? 0);
  const foulForReceivers = flag.possessionTeamId === receivers ? foulForFlag : 100 - foulForFlag;
  if (foulForReceivers <= 0) throw new RangeError('The foul spot is off the field');
  const foul = foulForReceivers >= 100 ? 80 : foulForReceivers;
  return Math.max(end, foul) - (accepted.eventYards ?? 0);
}

/**
 * Spec Q9: a flag's Event Yards locate a spot foul as the signed distance from the action's starting spot, measured
 * toward the goal of the flag's Possession Team. Only the flag of an accepted spot foul carries a value.
 */
export function checkFlagLocations<T extends EventFacts>({
  flags,
  accepted,
  acceptedFlag,
}: {
  flags: readonly T[];
  accepted: readonly T[];
  acceptedFlag?: T;
}): void {
  const spotFoul = accepted.some(event => locatesFoul(event.eventDetails));
  for (const flag of flags) {
    const located = flag.eventYards !== null;
    if (located && (!spotFoul || (acceptedFlag !== undefined && flag !== acceptedFlag)))
      throw new RangeError('Only the flag of an accepted spot foul records the foul spot (spec Q9)');
  }
  if (spotFoul && !flags.some(flag => flag.eventYards !== null))
    throw new RangeError('An accepted spot foul requires the foul spot on its flag Event Yards (spec Q9)');
}

/**
 * 14-1-1 and spec Q9: the Yards To Goal of the ball after spot-foul enforcement, for the acceptance Event's Possession
 * Team. The foul spot is the action's starting spot moved by the flag's Event Yards in the flag Team's direction; the
 * accepted yards then move the ball from there, positive toward the acceptance Team's goal.
 */
export function spotFoulYardsToGoal({
  flag,
  accepted,
  actionStart,
}: {
  flag: EventFacts;
  accepted: EventFacts;
  actionStart: { possessionTeamId: TeamId; yardsToGoal: number };
}): number {
  if (flag.eventYards === null || accepted.eventYards === null)
    throw new RangeError('An accepted spot foul requires the foul spot on its flag Event Yards (spec Q9)');
  const flip = (team: TeamId, other: TeamId, yardsToGoal: number) => (team === other ? yardsToGoal : 100 - yardsToGoal);
  const foulForFlagTeam =
    flip(actionStart.possessionTeamId, flag.possessionTeamId, actionStart.yardsToGoal) - flag.eventYards;
  if (foulForFlagTeam < 0 || foulForFlagTeam > 100) throw new RangeError('The foul spot is off the field');
  return flip(flag.possessionTeamId, accepted.possessionTeamId, foulForFlagTeam) - accepted.eventYards;
}

/**
 * NFLRB 14-1-2-Item 5: a Team B foul gives Team A first-and-10, except these, which keep the Down unless the distance
 * reaches the line to gain. Illegal formation by the defense is an exception only during a scrimmage kick (Item 5(10)).
 */
export function keepsDownForDefense(foulName: string, { scrimmageKick }: { scrimmageKick: boolean }): boolean {
  return (
    [
      'offsides',
      'neutralZoneInfraction',
      'delayOfGame',
      'defensiveDelayOfGame',
      'illegalSubstitution',
      'tooManyMenOnField',
      'defensiveTooManyMenOnField',
    ].includes(foulName) ||
    (scrimmageKick && foulName === 'illegalFormation')
  );
}

/**
 * At most two flags across an action and its enforcement, with one of the supported dispositions: one acceptance, one
 * decline, two declines, a decline then an acceptance, or offsetting. Unknown legacy offsetting may omit its flags.
 */
export function checkPenaltyOutcomes(flagCount: number, outcomeNames: readonly string[]): void {
  if (flagCount > 2) throw new RangeError('At most two flags are allowed across action and enforcement');
  const sequence = outcomeNames.join(',');
  const valid =
    flagCount === 0
      ? sequence === '' || sequence === 'penaltiesOffset'
      : flagCount === 1
        ? sequence === 'penaltyAccepted' || sequence === 'penaltyDeclined'
        : ['penaltyDeclined,penaltyDeclined', 'penaltyDeclined,penaltyAccepted', 'penaltiesOffset'].includes(sequence);
  if (!valid) throw new RangeError('Invalid penalty outcome combination or order');
}
