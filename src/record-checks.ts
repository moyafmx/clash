// Cross-record checks for a complete batch of Plays, Game States and Events: Play/Initial Game State agreement,
// Clock continuity, Drive order and Play Types from Events. Single-record parsing lives in ./football-entities.ts.
import { penaltyEventNames } from './event-interpretation.ts';
import {
  type Event,
  type EventId,
  FINAL_STATE_PLAY_ID,
  type Game,
  type GameId,
  type GameState,
  isInteger,
  type Play,
  type Player,
  type PlayId,
  sameGame,
  type TeamId,
  withoutInjuries,
} from './football-entities.ts';
import type { PlayOutcome, PlaySituation } from './play-type-checks.ts';
import { checkActionDetails, checkPenaltyGroups, checkPlayType, isContinuationFumble } from './play-type-checks.ts';
import { OVERTIME_PERIOD_SECONDS, OVERTIME_TIMEOUTS } from './rulebook/overtime.ts';

/** Facts supplied by the Game State boundary and the Rulebook, without generating either here. */
export interface PlayContext {
  initialState: Pick<
    GameState,
    | 'gameId'
    | 'playId'
    | 'gameStateSequence'
    | 'possessionTeamId'
    | 'clockSecondsRemaining'
    | 'clockRunStopStatus'
    | 'period'
  > &
    Partial<Pick<GameState, 'homeScore' | 'awayScore' | 'homeTeamId' | 'down'>>;
  possessionTeamIdAfterPlay: TeamId;
  touchdownTeamId: TeamId | null;
  mayOmitRegulationTry?: true;
}

export interface PlayTiming<State extends PlayContext['initialState']> {
  readonly play: Play;
  readonly initialState: State;
  readonly continuation: boolean;
  readonly startClock: number;
  readonly endClock: number;
}

/** Each Play's Events in their given order, grouped once. */
function eventLookup(events: readonly Event[]) {
  const groups = new Map<string, Event[]>();
  for (const event of events) {
    const id = `${event.gameId}:${event.playId}`;
    const group = groups.get(id);
    if (group) group.push(event);
    else groups.set(id, [event]);
  }
  return (gameId: GameId, playId: number): readonly Event[] => groups.get(`${gameId}:${playId}`) ?? [];
}

export function checkPlays<State extends PlayContext['initialState']>({
  plays,
  contexts,
  events = [],
}: {
  plays: readonly Play[];
  contexts: readonly (PlayContext & { initialState: State })[];
  events?: readonly Event[];
}): readonly PlayTiming<State>[] {
  const key = (gameId: GameId, playId: number) => `${gameId}:${playId}`;
  const eventsOf = eventLookup(events);
  const byPlay = new Map<string, PlayContext & { initialState: State }>();
  for (const context of contexts) {
    const state = context.initialState;
    if (state.playId === FINAL_STATE_PLAY_ID) continue;
    const id = key(state.gameId, state.playId);
    if (byPlay.has(id)) throw new RangeError(`Duplicate Initial Game State: ${id}`);
    byPlay.set(id, context);
  }
  const previous = new Map<GameId, { play: Play; context: PlayContext; endClock: number }>();
  const drives = new Map<GameId, { number: number; order: number; team: TeamId; closed: boolean }>();
  const timings: PlayTiming<State>[] = [];
  for (const play of [...plays].sort((a, b) => a.playId - b.playId)) {
    const context = byPlay.get(key(play.gameId, play.playId));
    if (!context) throw new RangeError('Missing matching Initial Game State');
    const state = context.initialState;
    const prior = previous.get(play.gameId);
    const continuation = isContinuationFumble({
      play,
      events: eventsOf(play.gameId, play.playId),
      previousPlay: prior?.play,
      previousEvents: eventsOf(play.gameId, play.playId - 1),
    });
    const copied =
      continuation &&
      prior !== undefined &&
      state.possessionTeamId === prior.context.initialState.possessionTeamId &&
      state.period === prior.context.initialState.period &&
      state.clockSecondsRemaining === prior.context.initialState.clockSecondsRemaining &&
      state.clockRunStopStatus === prior.context.initialState.clockRunStopStatus;
    const startClock = copied ? prior.endClock : state.clockSecondsRemaining;
    const endClock = startClock - play.playDurationSeconds;
    if (!copied && play.possessionTeamId !== state.possessionTeamId)
      throw new RangeError('Play possession disagrees with Initial Game State');
    if (state.gameStateSequence !== play.playId) throw new RangeError('Game State sequence must match Play number');
    const playEvents = eventsOf(play.gameId, play.playId);
    const cancelledConversion =
      play.playType === 'penalty' &&
      startClock === 0 &&
      state.down === null &&
      prior?.play.clockRunStopAfterPlay === 'expired' &&
      playEvents.some(
        event =>
          event.eventName === 'penaltiesOffset' ||
          (event.eventName === 'penaltyAccepted' &&
            (event.eventDetails === 'scrimmage' || event.eventDetails === 'spotFoul')),
      ) &&
      playEvents.every(event => penaltyEventNames.has(event.eventName) || !event.isRecorded) &&
      (playEvents.every(event => penaltyEventNames.has(event.eventName)) ||
        playEvents.some(
          event =>
            event.eventName === 'extraPointKick' ||
            event.eventName === 'twoPointConversionGood' ||
            event.eventName === 'twoPointConversionFailed',
        ));
    const conversion = play.playType === 'extraPoint' || play.playType === 'twoPointConversion' || cancelledConversion;
    // Enforcement between a score and its free kick (NFLRB 14-2-3, 11-3-3) has no Drive and, like the free kick, the
    // receiving Team's possession.
    const freeKickEnforcement =
      play.playType === 'penalty' &&
      play.driveNumber === null &&
      prior !== undefined &&
      (prior.play.playType === 'extraPoint' ||
        prior.play.playType === 'twoPointConversion' ||
        eventsOf(play.gameId, prior.play.playId).some(
          e => e.isRecorded && (e.eventName === 'fieldGoalGood' || e.eventName === 'safety'),
        ));
    if (
      !isInteger(startClock, conversion || play.playType === 'clock' ? 0 : 1) ||
      play.playDurationSeconds > startClock ||
      (play.playDurationSeconds === startClock) !== (play.clockRunStopAfterPlay === 'expired')
    )
      throw new RangeError('Play duration and Clock status disagree with Initial Game State Clock');
    if (play.playId !== (prior ? prior.play.playId + 1 : 1))
      throw new RangeError('Play numbers must be consecutive from 1');
    if (conversion && (!prior?.context.touchdownTeamId || prior.context.touchdownTeamId !== state.possessionTeamId))
      throw new RangeError("A conversion must follow its Team's touchdown");
    const omittedFinalTry =
      play.playType === 'clock' &&
      eventsOf(play.gameId, play.playId).some(event => event.eventName === 'endOfGame') &&
      (state.period === 'OT' || context.mayOmitRegulationTry === true);
    if (
      prior?.context.touchdownTeamId &&
      prior.play.clockRunStopAfterPlay === 'expired' &&
      !conversion &&
      !omittedFinalTry
    )
      throw new RangeError('Continued play after an expiring touchdown requires a conversion');
    if (conversion) {
      if (
        play.playDurationSeconds !== 0 ||
        state.clockRunStopStatus !== (state.clockSecondsRemaining === 0 ? 'expired' : 'stopped') ||
        play.clockRunStopAfterPlay !== state.clockRunStopStatus
      )
        throw new RangeError('Conversion must preserve its stopped or expired Clock without consuming time');
      if (
        !prior ||
        state.period !== prior.context.initialState.period ||
        state.clockSecondsRemaining !== prior.endClock
      )
        throw new RangeError('Conversion must follow the touchdown in the same Period at its ending Clock');
    }
    const transition =
      (play.playType === 'clock' && play.driveNumber === null) ||
      play.playType === 'kickoff' ||
      play.playType === 'onsideKick' ||
      continuation ||
      // Enforcement after a turnover or a free kick, or before a free kick, belongs to no Drive (ADR-0004).
      freeKickEnforcement ||
      (play.playType === 'penalty' &&
        play.driveNumber === null &&
        prior !== undefined &&
        (prior.context.possessionTeamIdAfterPlay !== prior.play.possessionTeamId ||
          prior.play.playType === 'kickoff' ||
          prior.play.playType === 'onsideKick') &&
        play.possessionTeamId === prior.context.possessionTeamIdAfterPlay) ||
      (conversion && (prior?.play.driveNumber === null || prior?.play.possessionTeamId !== state.possessionTeamId));
    const drive = drives.get(play.gameId);
    if (transition) {
      if (play.driveNumber !== null || play.playOrder !== null)
        throw new RangeError('Transition Play belongs to no Drive');
      if (drive) drive.closed = true;
    } else {
      const newDrive =
        !drive ||
        drive.closed ||
        (!conversion && prior?.context.possessionTeamIdAfterPlay !== prior?.play.possessionTeamId);
      const number = newDrive ? (drive?.number ?? 0) + 1 : drive.number;
      const order = newDrive ? 1 : drive.order + 1;
      if (
        play.driveNumber !== number ||
        play.playOrder !== order ||
        (!newDrive && drive.team !== play.possessionTeamId)
      )
        throw new RangeError('Invalid drive number, Play order, or possession');
      drives.set(play.gameId, { number, order, team: play.possessionTeamId, closed: false });
    }
    const halftimeSetup =
      play.playType === 'clock' &&
      state.period === 'Q3' &&
      prior?.context.initialState.period === 'Q2' &&
      prior.play.playType === 'clock' &&
      eventsOf(play.gameId, prior.play.playId).some(event => event.eventName === 'halftime');
    if (
      prior &&
      !halftimeSetup &&
      !['kickoff', 'onsideKick'].includes(play.playType) &&
      !freeKickEnforcement &&
      play.possessionTeamId !== (conversion ? prior.context.touchdownTeamId : prior.context.possessionTeamIdAfterPlay)
    )
      throw new RangeError('Play possession disagrees with previous outcome');
    // Enforcement after a touchdown comes before its conversion (NFLRB 14-2-3), which still follows that touchdown.
    const carried =
      ((play.playType === 'penalty' && !cancelledConversion) ||
        (play.playType === 'clock' &&
          eventsOf(play.gameId, play.playId).some(
            e => e.eventName === 'twoMinuteWarning' || e.eventName === 'timeout',
          ))) &&
      context.touchdownTeamId === null &&
      prior?.context.touchdownTeamId
        ? { ...context, touchdownTeamId: prior.context.touchdownTeamId }
        : context;
    previous.set(play.gameId, { play, context: carried, endClock });
    timings.push({ play, initialState: state, continuation, startClock, endClock });
  }
  const playKeys = new Set(plays.map(play => key(play.gameId, play.playId)));
  for (const id of byPlay.keys())
    if (!playKeys.has(id)) throw new RangeError(`Missing Play reference for Initial Game State: ${id}`);
  return timings;
}

export interface GameStateRecords {
  game: Game;
  plays: readonly Play[];
  states: readonly GameState[];
  isComplete: boolean;
  kickoffReceivingTeamIds?: ReadonlyMap<number, TeamId>;
  finalSituation?: Pick<GameState, 'possessionTeamId' | 'yardsToGoal'>;
  events?: readonly Event[];
}

/** Each Period's length in a Game: its regulation Period length, and 10 minutes for overtime. */
export function periodLengths(game: Pick<Game, 'periodSeconds'>): Readonly<Record<GameState['period'], number>> {
  const regulation = game.periodSeconds;
  return { Q1: regulation, Q2: regulation, Q3: regulation, Q4: regulation, OT: OVERTIME_PERIOD_SECONDS };
}

/** Context facts are supplied by callers; this function does not simulate a Game or run the Rulebook. */
export function checkGameStates({
  game,
  plays,
  states,
  isComplete,
  kickoffReceivingTeamIds = new Map(),
  finalSituation,
  events = [],
}: GameStateRecords): void {
  const eventsOf = eventLookup(events);
  const byPlay = new Map<number, Play>();
  for (const play of plays) {
    if (!sameGame(play, game)) throw new RangeError('Play belongs to another Game');
    if (byPlay.has(play.playId)) throw new RangeError('Duplicate Play');
    byPlay.set(play.playId, play);
  }
  const ordered = [...states].sort((a, b) => a.playId - b.playId);
  const overtimeIndex = ordered.findIndex(state => state.period === 'OT');
  if (overtimeIndex !== -1 && ordered.slice(overtimeIndex).some(state => state.period !== 'OT'))
    throw new RangeError('Game has at most one OT Period and cannot leave OT');
  const seen = new Set<number>();
  for (const state of states) {
    if (!sameGame(state, game)) throw new RangeError('Game State belongs to another Game');
    if (state.period === 'OT' && (state.homeTimeouts > OVERTIME_TIMEOUTS || state.awayTimeouts > OVERTIME_TIMEOUTS))
      throw new RangeError('Overtime allows at most two timeouts per Team');
    if (seen.has(state.playId)) throw new RangeError('Duplicate Game State');
    seen.add(state.playId);
    if (state.homeTeamId !== game.homeTeamId || state.awayTeamId !== game.awayTeamId)
      throw new RangeError('Game State Teams disagree with Game');
    if (state.clockSecondsRemaining > periodLengths(game)[state.period])
      throw new RangeError('Game State Clock exceeds Period length');
    if (state.playId === FINAL_STATE_PLAY_ID) {
      if (!isComplete) throw new RangeError('Incomplete Game has a final state');
      if (
        finalSituation &&
        (state.possessionTeamId !== finalSituation.possessionTeamId || state.yardsToGoal !== finalSituation.yardsToGoal)
      )
        throw new RangeError('Game State does not retain final situation');
      continue;
    }
    const play = byPlay.get(state.playId);
    if (!play) throw new RangeError('Game State has no matching Play');
    const previousPlay = byPlay.get(play.playId - 1);
    const previousState = states.find(s => s.playId === play.playId - 1 && s.gameId === play.gameId);
    const continuation = isContinuationFumble({
      play,
      events: eventsOf(play.gameId, play.playId),
      previousPlay,
      previousEvents: eventsOf(play.gameId, play.playId - 1),
    });
    const copiedFields: readonly (keyof GameState)[] = [
      'homeTeamId',
      'awayTeamId',
      'possessionTeamId',
      'homeScore',
      'awayScore',
      'homeTimeouts',
      'awayTimeouts',
      'down',
      'yardsToDown',
      'yardsToGoal',
      'period',
      'clockSecondsRemaining',
      'clockRunStopStatus',
    ];
    const copied =
      continuation && previousState !== undefined && copiedFields.every(field => state[field] === previousState[field]);
    if (continuation && !copied) throw new RangeError('Continuation Fumble requires a copied Initial Game State');
    if (!copied && play.possessionTeamId !== state.possessionTeamId)
      throw new RangeError('Play possession disagrees with Initial Game State');
    if (
      ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].some(type => type === play.playType) &&
      state.down !== null
    )
      throw new RangeError('Kickoff and conversion states must have null down and distance');
    if (play.playType === 'kickoff' && state.possessionTeamId !== kickoffReceivingTeamIds.get(play.playId))
      throw new RangeError('Kickoff state must assign possession to the supplied receiving Team');
  }
  for (const play of plays) if (!seen.has(play.playId)) throw new RangeError('Play has no Initial Game State');
  if (isComplete && !seen.has(FINAL_STATE_PLAY_ID))
    throw new RangeError('Completed Game requires one final Game State');
}

/** Validates a complete Play/Event batch, including Plays whose Events have not been supplied. */
export function checkEvents({
  plays,
  events,
  games,
  players,
  situations = [],
}: {
  plays: readonly Play[];
  events: readonly Event[];
  games: readonly Game[];
  players: readonly Player[];
  situations?: readonly PlaySituation[];
}): PlayOutcome[] {
  const outcomes: PlayOutcome[] = [];
  for (const situation of situations) {
    if (
      !isInteger(situation.initialYardsToGoal, 0, 100) ||
      (situation.endingYardsToGoal !== undefined && !isInteger(situation.endingYardsToGoal, 0, 100)) ||
      (situation.fieldGoalDistance !== undefined && !isInteger(situation.fieldGoalDistance, 1))
    )
      throw new RangeError('Invalid supplied Play situation');
  }
  for (const action of [...plays, ...events]) {
    const game = games.find(game => sameGame(game, action));
    if (!game) throw new RangeError('Missing Game reference');
    checkActionDetails({ action, game, players });
  }
  const key = (gameId: GameId, playId: PlayId) => `${gameId}:${playId}`;
  const groups = new Map<string, { ids: Set<EventId>; orders: Set<number>; events: Event[]; play: Play }>();
  for (const play of plays) {
    const id = key(play.gameId, play.playId);
    if (groups.has(id)) throw new RangeError(`Duplicate Play: ${id}`);
    groups.set(id, { ids: new Set(), orders: new Set(), events: [], play });
  }
  for (const event of events) {
    const id = key(event.gameId, event.playId);
    const group = groups.get(id);
    if (!group) throw new RangeError(`Event has no matching Play: ${id}`);
    if (group.ids.has(event.eventId)) throw new RangeError(`Duplicate Event identity: ${id}:${event.eventId}`);
    if (group.orders.has(event.eventOrder)) throw new RangeError(`Duplicate Event order: ${id}:${event.eventOrder}`);
    group.events.push(event);
    group.ids.add(event.eventId);
    group.orders.add(event.eventOrder);
  }
  // Injuries are checked here, then left out: the Rulebook ignores them, so the Play Type checks never see one.
  const adjudicated = withoutInjuries(events);
  checkPenaltyGroups({ plays, events: adjudicated, games });
  for (const [id, group] of groups) {
    if (group.ids.size === 0) throw new RangeError(`Play requires at least one Event: ${id}`);
    for (let order = 1; order <= group.orders.size; order++)
      if (!group.orders.has(order)) throw new RangeError(`Event order must be consecutive from 1: ${id}`);
    for (const event of group.events) {
      if (
        event.isPlayStart !== (event.eventOrder === 1) ||
        event.isPlayEnd !== (event.eventOrder === group.events.length)
      )
        throw new RangeError(`Event start/end flags must match first/last order: ${id}`);
      if (event.isPlayStart && event.possessionTeamId !== group.play.possessionTeamId)
        throw new RangeError(`Starting Event possession must match Play: ${id}`);
      if (event.eventName === 'injury' && !event.isPlayEnd) throw new RangeError(`An injury must end its Play: ${id}`);
    }
    const own = withoutInjuries(group.events);
    const game = games.find(game => game.gameId === group.play.gameId);
    if (!game) throw new RangeError('Missing Game reference');
    outcomes.push(
      checkPlayType({
        play: group.play,
        events: own.sort((a, b) => a.eventOrder - b.eventOrder),
        game,
        players,
        previousPlay: plays.find(p => p.gameId === group.play.gameId && p.playId === group.play.playId - 1),
        previousEvents: adjudicated
          .filter(e => e.gameId === group.play.gameId && e.playId === group.play.playId - 1)
          .sort((a, b) => a.eventOrder - b.eventOrder),
        followingPlay: plays.find(p => p.gameId === group.play.gameId && p.playId === group.play.playId + 1),
        followingEvents: adjudicated
          .filter(e => e.gameId === group.play.gameId && e.playId === group.play.playId + 1)
          .sort((a, b) => a.eventOrder - b.eventOrder),
        situation: situations.find(s => s.gameId === group.play.gameId && s.playId === group.play.playId),
        previousSituation: situations.find(s => s.gameId === group.play.gameId && s.playId === group.play.playId - 1),
      }),
    );
  }
  return outcomes;
}
