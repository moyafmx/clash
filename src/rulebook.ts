import {
  type ActionInterpretation,
  associateAcceptedFlag,
  type ClockEventName,
  checkFlagLocations,
  checkPenaltyOutcomes,
  interpretAction,
  interpretTry,
  keepsDownForDefense,
  kickEndOrFoulSpotYardsToGoal,
  locatesFoul,
  penaltyEventNames,
  spotFoulYardsToGoal,
} from './event-interpretation.ts';
import {
  type Event,
  type Game,
  type GameState,
  type Play,
  type PlayerId,
  parseEvent,
  parseGameState,
  parsePlay,
  type TeamId,
} from './football-entities.ts';

type GameStateValues = Omit<GameState, 'playId' | 'gameStateSequence'>;
type ActionEvent = Omit<Event, 'gameId' | 'leagueId' | 'seasonId' | 'playId' | 'eventId' | 'eventName'> & {
  eventId: number;
  eventName: string;
};

interface DriveContext {
  lastDriveNumber: number;
  active?: { possessionTeamId: TeamId; lastPlayOrder: number };
}

interface OvertimeHistory {
  plays: readonly Play[];
  events: readonly Event[];
}

interface RulebookAction {
  initialState: GameStateValues;
  events: readonly ActionEvent[];
  elapsedClockSeconds: number;
  lastUsedPlayId: number;
  /** Recorded Plays and Events from the start of overtime through the preceding Play. */
  overtimeHistory?: OvertimeHistory;
  /** Only when both flags fit the recorded enforcement: the accepted flag's index in the ordered Events. */
  acceptedFlagIndex?: number;
}

type ScrimmageInput = RulebookAction & {
  startingPlayType: 'rush' | 'pass';
  driveContext: DriveContext;
};

type TryInput = RulebookAction & {
  startingPlayType: 'extraPoint' | 'twoPointConversion';
  driveContext: DriveContext;
};

type ScrimmageKickInput = RulebookAction & {
  startingPlayType: 'punt' | 'fieldGoal';
  driveContext: DriveContext;
};

type FreeKickInput = RulebookAction & { startingPlayType: 'kickoff' | 'onsideKick' };

export type RulebookInput =
  | ScrimmageInput
  | TryInput
  | ScrimmageKickInput
  | FreeKickInput
  | (RulebookAction & { startingPlayType: 'interception' | 'fumble' | 'penalty' });

export interface RulebookResult {
  plays: readonly Play[];
  events: readonly Event[];
  resultingState: GameStateValues;
  allowedPlayTypes: ReadonlySet<Play['playType']>;
  nextPlaySetups?: ReadonlyMap<Play['playType'], GameStateValues>;
  clockInitialState?: GameStateValues;
  /** Teams currently eligible to select the Timeout Clock action. */
  timeoutTeams?: ReadonlySet<TeamId>;
  /** The completed action's ending Clock, when a Period boundary gives the next Game State a new Period. */
  endingClock?: Pick<GameState, 'period' | 'clockSecondsRemaining' | 'clockRunStopStatus'>;
  /** A tied regulation offers the opening overtime Kickoff. */
  regulationEnd?: 'complete' | 'tied';
  /** The separate enforcement Play's Initial Game State: the end of the action that stands, before enforcement. */
  enforcementInitialState?: GameStateValues;
}

type ClockInput = {
  state: GameStateValues;
  lastUsedPlayId: number;
  driveContext?: DriveContext;
  nextPlaySetups?: RulebookResult['nextPlaySetups'];
  allowedPlayTypes?: RulebookResult['allowedPlayTypes'];
  overtimeHistory?: OvertimeHistory;
} & (
  | { kind: 'warning' }
  | { kind: 'timeout'; callingTeamId: TeamId; elapsedClockSeconds: number }
  | { kind: 'periodEnd' }
  | { kind: 'overtimeEnd'; outcome: 'complete' | 'incomplete'; elapsedClockSeconds: number }
);

type RegulationPeriod = Exclude<GameState['period'], 'OT'>;

interface RulebookGame {
  game: Game;
  firstPeriodSeconds?: number;
  /** Later regulation Period lengths; each defaults to the first Period's. */
  periodSeconds?: Partial<Record<Exclude<RegulationPeriod, 'Q1'>, number>>;
  openingKickoff?: Play;
  toss?: () => 'home' | 'away';
  /** The visiting Team calls; the selected Team receives, as at the opening Kickoff. */
  overtimeToss?: (callingTeamId: TeamId) => 'home' | 'away';
}

export function createRulebook({
  game,
  firstPeriodSeconds = 900,
  periodSeconds = {},
  openingKickoff,
  toss = () => (Math.random() < 0.5 ? 'home' : 'away'),
  overtimeToss = toss,
}: RulebookGame) {
  const lengths: Record<RegulationPeriod, number> = {
    Q1: firstPeriodSeconds,
    Q2: periodSeconds.Q2 ?? firstPeriodSeconds,
    Q3: periodSeconds.Q3 ?? firstPeriodSeconds,
    Q4: periodSeconds.Q4 ?? firstPeriodSeconds,
  };
  // The Two-Minute Warning needs a Q2 and Q4 longer than two minutes.
  if (
    Object.values(lengths).some(seconds => !Number.isSafeInteger(seconds) || seconds <= 0) ||
    lengths.Q2 <= 120 ||
    lengths.Q4 <= 120
  )
    throw new RangeError('Each regulation Period requires a positive whole number of seconds');

  const { leagueId, seasonId, gameId, homeTeamId, awayTeamId } = game;
  const isGameRecord = (record: Pick<Game, 'gameId' | 'leagueId' | 'seasonId'>) =>
    record.gameId === gameId && record.leagueId === leagueId && record.seasonId === seasonId;
  if (
    openingKickoff &&
    (!isGameRecord(openingKickoff) ||
      openingKickoff.playType !== 'kickoff' ||
      openingKickoff.playId !== 1 ||
      (openingKickoff.possessionTeamId !== homeTeamId && openingKickoff.possessionTeamId !== awayTeamId))
  )
    throw new RangeError('Expected the recorded opening Kickoff of this Game');

  const openingReceiver = openingKickoff?.possessionTeamId ?? (toss() === 'home' ? homeTeamId : awayTeamId);
  let overtimeReceiver: TeamId | undefined;
  const setup = {
    openingReceiver,
    lengths,
    overtimeReceiver: () => (overtimeReceiver ??= overtimeToss(awayTeamId) === 'home' ? homeTeamId : awayTeamId),
  };
  const initialState: GameStateValues = {
    leagueId,
    seasonId,
    gameId,
    homeTeamId,
    awayTeamId,
    possessionTeamId: openingReceiver,
    homeScore: 0,
    awayScore: 0,
    homeTimeouts: 3,
    awayTimeouts: 3,
    down: null,
    yardsToDown: null,
    yardsToGoal: 35,
    period: 'Q1',
    clockSecondsRemaining: firstPeriodSeconds,
    clockRunStopStatus: 'stopped',
  };
  return {
    openingSetup: {
      initialState,
      lastUsedPlayId: 0,
      allowedPlayTypes: new Set<Play['playType']>(['kickoff']),
    },
    adjudicatePlay(input: RulebookInput): RulebookResult {
      const state = input.initialState;
      if (!isGameRecord(state) || state.homeTeamId !== homeTeamId || state.awayTeamId !== awayTeamId)
        throw new RangeError('Rulebook requires the Initial Game State of its Game');
      if (input.lastUsedPlayId === 0 && state.possessionTeamId !== openingReceiver)
        throw new RangeError('Opening Kickoff must use the Rulebook’s receiving Team');
      if (atRunningWarning(state)) throw new RangeError('Resolve the Two-Minute Warning before the next action');
      if (state.period === 'OT') {
        parseGameState({ ...state, playId: input.lastUsedPlayId + 1, gameStateSequence: input.lastUsedPlayId + 1 });
        checkOvertimeHistory(state, input.lastUsedPlayId, input.overtimeHistory);
        if (!input.overtimeHistory?.plays.length) {
          if (
            input.startingPlayType !== 'kickoff' ||
            state.clockSecondsRemaining !== 600 ||
            state.clockRunStopStatus !== 'stopped' ||
            state.yardsToGoal !== 35 ||
            state.homeScore !== state.awayScore ||
            state.homeTimeouts !== 2 ||
            state.awayTimeouts !== 2 ||
            (overtimeReceiver !== undefined && state.possessionTeamId !== overtimeReceiver)
          )
            throw new RangeError('Overtime must open with its Kickoff at 10:00');
        }
      }
      const result = closeAction(input, adjudicatePlay(input), setup);
      return result.regulationEnd === 'tied' ? result : offerTimeout(result);
    },
    adjudicateClock(input: ClockInput): RulebookResult {
      const { state, lastUsedPlayId, driveContext } = input;
      if (!isGameRecord(state) || state.homeTeamId !== homeTeamId || state.awayTeamId !== awayTeamId)
        throw new RangeError('Rulebook requires a Game State of its Game');
      if (!Number.isInteger(lastUsedPlayId) || lastUsedPlayId < 1 || lastUsedPlayId >= 998)
        throw new RangeError('Clock Play requires a preceding Play and an available Play ID');
      parseGameState({ ...state, playId: lastUsedPlayId + 1, gameStateSequence: lastUsedPlayId + 1 });
      if (state.period === 'OT' && input.kind !== 'overtimeEnd') {
        checkOvertimeHistory(state, lastUsedPlayId, input.overtimeHistory);
        if (!input.overtimeHistory?.plays.length) throw new RangeError('Overtime requires its recorded Kickoff');
      }
      const result = {
        plays: [],
        events: [],
        resultingState: stateValues(state),
        allowedPlayTypes:
          input.allowedPlayTypes ??
          new Set(
            input.nextPlaySetups?.keys() ?? (state.down === null ? ['kickoff', 'onsideKick'] : scrimmagePlayTypes()),
          ),
        ...(input.nextPlaySetups && { nextPlaySetups: input.nextPlaySetups }),
      } satisfies RulebookResult;
      const active = driveContext?.active;
      const freeKickPending = result.allowedPlayTypes.has('kickoff') || result.allowedPlayTypes.has('onsideKick');
      const group =
        !freeKickPending && driveContext && active && active.possessionTeamId === state.possessionTeamId
          ? { driveNumber: driveContext.lastDriveNumber, playOrder: active.lastPlayOrder + 1 }
          : null;
      const record = { result, state, lastUsedPlayId, group };
      const before = state.clockSecondsRemaining;
      const running = state.clockRunStopStatus === 'running';
      const warningPeriod = hasTwoMinuteWarning(state.period);
      if (input.kind === 'warning') {
        if (!warningPeriod || !running || before < 120)
          throw new RangeError(
            'A between-Play Two-Minute Warning requires a running Q2, Q4 or OT Clock at or above 2:00',
          );
        return offerTimeout(stopClock(record, ['twoMinuteWarning'], before - 120));
      }
      if (input.kind === 'timeout') {
        const { callingTeamId, elapsedClockSeconds } = input;
        if (
          !timeoutTeams(result).has(callingTeamId) ||
          !Number.isInteger(elapsedClockSeconds) ||
          elapsedClockSeconds < 0 ||
          (!running && elapsedClockSeconds !== 0) ||
          elapsedClockSeconds >= before ||
          (warningPeriod && running && (before === 120 || (before > 120 && before - elapsedClockSeconds <= 120)))
        )
          throw new RangeError('Timeout is unavailable at this Clock or for the calling Team');
        return offerTimeout(stopClock(record, ['timeout'], elapsedClockSeconds, callingTeamId));
      }
      if (input.kind === 'overtimeEnd') {
        if (
          state.period !== 'OT' ||
          !Number.isInteger(input.elapsedClockSeconds) ||
          input.elapsedClockSeconds < 0 ||
          input.elapsedClockSeconds > before ||
          (input.elapsedClockSeconds > 0 && (!running || input.elapsedClockSeconds !== before))
        )
          throw new RangeError('Invalid supplied overtime closure');
        return closeOvertime(record, input.elapsedClockSeconds, input.outcome);
      }
      if ((before > 0 && (!running || (warningPeriod && before >= 120))) || result.allowedPlayTypes.has('extraPoint'))
        throw new RangeError(
          'Period cannot close before a pending warning, required Conversion, or running Clock expiry',
        );
      if (state.period === 'OT') {
        return closeOvertime(record, before);
      }
      const closed = closeRegulation(record, setup, before);
      return closed.regulationEnd === 'tied' ? closed : offerTimeout(closed);
    },
  };
}

type RegulationSetup = {
  openingReceiver: TeamId;
  lengths: Record<RegulationPeriod, number>;
  overtimeReceiver: () => TeamId;
};
type ClockRecord = {
  result: RulebookResult;
  state: GameStateValues;
  lastUsedPlayId: number;
  group: { driveNumber: number; playOrder: number } | null;
};

function hasTwoMinuteWarning(period: GameState['period']): boolean {
  return period === 'Q2' || period === 'Q4' || period === 'OT';
}

function atRunningWarning(state: GameStateValues): boolean {
  return (
    hasTwoMinuteWarning(state.period) && state.clockRunStopStatus === 'running' && state.clockSecondsRemaining === 120
  );
}

function timeoutTeams(result: RulebookResult): ReadonlySet<TeamId> {
  const state = result.resultingState;
  const teams = new Set<TeamId>();
  if (
    ![...result.allowedPlayTypes].some(type => type !== 'clock') ||
    state.clockSecondsRemaining <= 0 ||
    atRunningWarning(state)
  )
    return teams;
  if (state.homeTimeouts > 0) teams.add(state.homeTeamId);
  if (state.awayTimeouts > 0) teams.add(state.awayTeamId);
  return teams;
}

function offerTimeout(result: RulebookResult): RulebookResult {
  const teams = timeoutTeams(result);
  const allowedPlayTypes = new Set(result.allowedPlayTypes);
  allowedPlayTypes.delete('clock');
  if (teams.size) allowedPlayTypes.add('clock');
  return { ...result, timeoutTeams: teams, allowedPlayTypes };
}

function stopClock(
  { result, state, lastUsedPlayId, group }: ClockRecord,
  names: readonly ClockEventName[],
  elapsed: number,
  callingTeamId?: TeamId,
): RulebookResult {
  const clockSecondsRemaining = state.clockSecondsRemaining - elapsed;
  const clockRunStopStatus = clockSecondsRemaining === 0 ? 'expired' : 'stopped';
  const homeTimeouts = state.homeTimeouts - Number(callingTeamId === state.homeTeamId);
  const awayTimeouts = state.awayTimeouts - Number(callingTeamId === state.awayTeamId);
  const update = (values: GameStateValues): GameStateValues => ({
    ...values,
    clockSecondsRemaining,
    clockRunStopStatus,
    homeTimeouts,
    awayTimeouts,
  });
  const play = parsePlay({
    ...state,
    ...(group ?? { driveNumber: null, playOrder: null }),
    playId: lastUsedPlayId + 1,
    playType: 'clock',
    playDurationSeconds: elapsed,
    clockRunStopAfterPlay: clockRunStopStatus,
    yardGain: null,
    mainPlayerId: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
  });
  const events = names.map((eventName, offset) =>
    parseEvent({
      ...play,
      eventId: offset + 1,
      eventOrder: offset + 1,
      eventName,
      eventDetails:
        eventName === 'timeout' ? (callingTeamId === state.possessionTeamId ? 'possessionTeam' : 'opponent') : null,
      eventYards: null,
      isRecorded: true,
      isPlayStart: offset === 0,
      isPlayEnd: offset === names.length - 1,
    }),
  );
  return {
    ...result,
    plays: [...result.plays, play],
    events: [...result.events, ...events],
    clockInitialState: stateValues(state),
    resultingState: update(state),
    ...(result.nextPlaySetups && {
      nextPlaySetups: new Map([...result.nextPlaySetups].map(([type, values]) => [type, update(values)])),
    }),
  };
}

function closeRegulation(record: ClockRecord, game: RegulationSetup, elapsed: number): RulebookResult {
  const {
    state: { period },
    result,
  } = record;
  const carry = (state: GameStateValues, next: RegulationPeriod): GameStateValues => ({
    ...state,
    period: next,
    clockSecondsRemaining: game.lengths[next],
    clockRunStopStatus: 'stopped',
  });
  const endingClock = { period, clockSecondsRemaining: 0, clockRunStopStatus: 'expired' as const };
  if (period === 'Q1' || period === 'Q3') {
    const closed = stopClock(record, ['endOfQuarter'], elapsed);
    const next = period === 'Q1' ? 'Q2' : 'Q4';
    return {
      ...closed,
      endingClock,
      resultingState: carry(result.resultingState, next),
      ...(result.nextPlaySetups && {
        nextPlaySetups: new Map([...result.nextPlaySetups].map(([type, setup]) => [type, carry(setup, next)])),
      }),
    };
  }
  if (period === 'Q2') {
    const closed = stopClock({ ...record, group: null }, ['endOfHalf', 'halftime'], elapsed);
    const half = carry({ ...closed.resultingState, homeTimeouts: 3, awayTimeouts: 3 }, 'Q3');
    const nextPlaySetups = freeKickSetups(half, game.openingReceiver);
    return {
      ...closed,
      endingClock,
      resultingState: nextPlaySetups.get('kickoff') ?? half,
      ...offering(nextPlaySetups),
    };
  }
  const tied = record.state.homeScore === record.state.awayScore;
  const { nextPlaySetups: _setups, ...closed } = stopClock(
    { ...record, group: null },
    tied ? ['endOfRegulation'] : ['endOfRegulation', 'endOfGame'],
    elapsed,
  );
  if (tied) {
    const receiver = game.overtimeReceiver();
    const kickoff: GameStateValues = {
      ...closed.resultingState,
      period: 'OT',
      possessionTeamId: receiver,
      down: null,
      yardsToDown: null,
      yardsToGoal: 35,
      homeTimeouts: 2,
      awayTimeouts: 2,
      clockSecondsRemaining: 600,
      clockRunStopStatus: 'stopped',
    };
    return {
      ...closed,
      endingClock,
      regulationEnd: 'tied',
      resultingState: kickoff,
      ...offering(new Map([['kickoff', kickoff]])),
    };
  }
  return {
    ...closed,
    endingClock,
    regulationEnd: 'complete',
    allowedPlayTypes: new Set(),
    resultingState: { ...closed.resultingState, down: null, yardsToDown: null },
  };
}

function closeOvertime(
  record: ClockRecord,
  elapsed: number,
  outcome: 'complete' | 'incomplete' = 'complete',
): RulebookResult {
  const { nextPlaySetups: _setups, ...closed } = stopClock(
    { ...record, group: null },
    outcome === 'complete' ? ['endOfOvertime', 'endOfGame'] : ['endOfOvertime'],
    elapsed,
  );
  const { clockSecondsRemaining, clockRunStopStatus } = closed.resultingState;
  return {
    ...closed,
    endingClock: { period: 'OT', clockSecondsRemaining, clockRunStopStatus },
    resultingState: { ...closed.resultingState, down: null, yardsToDown: null },
    allowedPlayTypes: new Set(),
  };
}

function checkOvertimeHistory(state: GameStateValues, lastUsedPlayId: number, history?: OvertimeHistory) {
  if (state.clockSecondsRemaining > 600) throw new RangeError('Overtime Clock cannot exceed 10:00');
  if (!history) return;
  const { plays, events } = history;
  const belongs = (record: Play | Event) =>
    record.gameId === state.gameId && record.leagueId === state.leagueId && record.seasonId === state.seasonId;
  const ids = new Set(plays.map(play => play.playId));
  if (
    (plays.length > 0 && plays[0].playType !== 'kickoff') ||
    plays.some((play, index) => !belongs(play) || play.playId !== lastUsedPlayId - plays.length + index + 1) ||
    events.some(event => !belongs(event) || !ids.has(event.playId) || event.eventName === 'endOfOvertime')
  )
    throw new RangeError('Expected this Game’s recorded overtime Plays through the preceding Play');
}

function overtimeReadyToDecide(input: RulebookInput, result: RulebookResult): boolean {
  const other = (team: TeamId) =>
    team === input.initialState.homeTeamId ? input.initialState.awayTeamId : input.initialState.homeTeamId;
  const plays = [...(input.overtimeHistory?.plays ?? []), ...result.plays];
  const firstReceiver = plays[0]?.possessionTeamId;
  const eventsByPlay = new Map<number, Event[]>();
  for (const event of [...(input.overtimeHistory?.events ?? []), ...result.events]) {
    if (!event.isRecorded) continue;
    const group = eventsByPlay.get(event.playId) ?? [];
    group.push(event);
    eventsByPlay.set(event.playId, group);
  }
  const completed = new Set<TeamId>();
  let active: TeamId | undefined;
  let firstScoreless = false;
  const finish = (outcome: 'score' | 'empty') => {
    if (active === undefined) return;
    if (active === firstReceiver && !completed.has(active)) firstScoreless = outcome === 'empty';
    completed.add(active);
    active = undefined;
  };
  const possess = (team: TeamId) => {
    if (active === team) return;
    finish('empty');
    active = team;
  };
  for (const play of plays) {
    if (['clock', 'penalty', 'extraPoint', 'twoPointConversion'].includes(play.playType)) continue;
    // A free kick gives the receivers their opportunity even when the kicking Team recovers it.
    possess(play.playType === 'onsideKick' ? other(play.possessionTeamId) : play.possessionTeamId);
    for (const event of (eventsByPlay.get(play.playId) ?? []).sort((a, b) => a.eventOrder - b.eventOrder)) {
      if (event.eventName === 'possessionChange') possess(other(event.possessionTeamId));
      if (event.eventName === 'onsideKickSuccessful') possess(play.possessionTeamId);
      if (event.eventName === 'touchdown' || event.eventName === 'fieldGoalGood') finish('score');
      if (event.eventName === 'safety') finish('empty');
    }
  }
  // A missed kick or turnover on downs can award a new series without a possessionChange Event.
  if (result.resultingState.down !== null) possess(result.resultingState.possessionTeamId);
  return firstScoreless || completed.size === 2;
}

function possessionScoreMargin(state: GameStateValues): number {
  const homeMargin = state.homeScore - state.awayScore;
  return state.possessionTeamId === state.homeTeamId ? homeMargin : -homeMargin;
}

function conversionCanChangeWinner(margin: number): boolean {
  return margin >= -2 && margin <= 0;
}

function closeAction(input: RulebookInput, result: RulebookResult, game: RegulationSetup): RulebookResult {
  const { period, clockSecondsRemaining: before } = input.initialState;
  const remaining = before - input.elapsedClockSeconds;
  const overtime = period === 'OT';
  const warning = hasTwoMinuteWarning(period) && before > 120 && remaining <= 120;
  const last = result.plays.at(-1);
  if (!last) return result;
  const { resultingState, allowedPlayTypes } = result;
  const tryPending = allowedPlayTypes.has('extraPoint');
  const freeKickPending = allowedPlayTypes.has('kickoff');
  const margin = possessionScoreMargin(resultingState);
  const deciding = overtime && overtimeReadyToDecide(input, result);
  const tryOmitted =
    tryPending &&
    (period === 'Q4' || (overtime && (deciding || remaining === 0))) &&
    !conversionCanChangeWinner(margin);
  const overtimeEnds = overtime && (remaining === 0 || (deciding && margin !== 0)) && (!tryPending || tryOmitted);
  if (warning && remaining === 0) throw new RangeError('A live Play cannot cross the warning and expire the Period');
  if (!overtimeEnds && !warning && (remaining > 0 || (tryPending && !tryOmitted))) return result;
  const possessionTeamId = freeKickPending
    ? result.events
        .filter(e => e.playId === last.playId && e.isRecorded && e.eventName === 'possessionChange')
        .reduce(
          team => (team === resultingState.homeTeamId ? resultingState.awayTeamId : resultingState.homeTeamId),
          last.possessionTeamId,
        )
    : resultingState.possessionTeamId;
  const state = {
    ...resultingState,
    possessionTeamId,
    clockSecondsRemaining: remaining,
    clockRunStopStatus: last.clockRunStopAfterPlay,
  };
  const group =
    !freeKickPending && last.driveNumber !== null && last.possessionTeamId === possessionTeamId
      ? { driveNumber: last.driveNumber, playOrder: last.playOrder + 1 }
      : null;
  const record = { result, state, lastUsedPlayId: last.playId, group };
  if (overtimeEnds) return closeOvertime(record, 0);
  if (warning) return stopClock(record, ['twoMinuteWarning'], 0);
  return closeRegulation(record, game, 0);
}

export function adjudicatePlay(input: RulebookInput): RulebookResult {
  if (!Number.isInteger(input.lastUsedPlayId) || input.lastUsedPlayId < 0 || input.lastUsedPlayId >= 998)
    throw new RangeError('Invalid last used Play ID');
  if (input.lastUsedPlayId === 0 && (input.startingPlayType !== 'kickoff' || input.initialState.period !== 'Q1'))
    throw new RangeError('The opening Play must be a Q1 Kickoff');
  if (input.events.some(isPenaltyEvent)) return adjudicatePenalties(input);
  return adjudicateAction(input);
}

function adjudicateAction(input: RulebookInput): RulebookResult {
  switch (input.startingPlayType) {
    case 'kickoff':
    case 'onsideKick':
    case 'punt':
    case 'fieldGoal':
      return adjudicateKick(input);
    case 'rush':
    case 'pass':
      return adjudicateScrimmage(input);
    case 'extraPoint':
    case 'twoPointConversion':
      return adjudicateTry(input);
    default:
      throw new RangeError(`Unsupported Rulebook starting Play Type: ${input.startingPlayType}`);
  }
}

function recordSinglePossessionAction({ initialState, events: actionEvents, lastUsedPlayId }: RulebookInput) {
  const { leagueId, seasonId, gameId } = initialState;
  const identity = { leagueId, seasonId, gameId, playId: lastUsedPlayId + 1 };
  const events = actionEvents.map(event => parseEvent({ ...event, ...identity }));
  if (
    new Set(events.map(event => event.eventId)).size !== events.length ||
    events.some(
      (event, index) =>
        !event.isRecorded ||
        event.eventOrder !== index + 1 ||
        event.isPlayStart !== (index === 0) ||
        event.isPlayEnd !== (index === events.length - 1),
    )
  )
    throw new RangeError('Invalid Event identity, order, boundary, or recorded status');
  return { identity, events };
}

function scrimmagePlayTypes(): ReadonlySet<Play['playType']> {
  return new Set(['rush', 'pass', 'punt', 'fieldGoal']);
}

function nextDrivePlay(context: DriveContext | undefined, team: TeamId) {
  if (!context || !Number.isInteger(context.lastDriveNumber) || context.lastDriveNumber < 0)
    throw new RangeError('Scrimmage requires the last assigned Drive number');
  if (!context.active) return { driveNumber: context.lastDriveNumber + 1, playOrder: 1 };
  const { possessionTeamId, lastPlayOrder } = context.active;
  if (
    context.lastDriveNumber === 0 ||
    possessionTeamId !== team ||
    !Number.isInteger(lastPlayOrder) ||
    lastPlayOrder < 1
  )
    throw new RangeError('Invalid active Drive for the Possession Team');
  return { driveNumber: context.lastDriveNumber, playOrder: lastPlayOrder + 1 };
}

/** Assigns consecutive Play IDs to the interpreted groups, with row-local Event order and boundary markers. */
function assignGroups<G extends { events: readonly Event[] }>(groups: readonly G[], lastUsedPlayId: number) {
  return groups.map((group, offset) => {
    const playId = lastUsedPlayId + 1 + offset;
    if (playId >= 999) throw new RangeError('Invalid last used Play ID');
    return {
      group,
      playId,
      events: group.events.map((event, index) =>
        parseEvent({
          ...event,
          playId,
          eventOrder: index + 1,
          isPlayStart: index === 0,
          isPlayEnd: index === group.events.length - 1,
        }),
      ),
    };
  });
}

/** An on-field spot and a Possession Team from this Game. */
function isPlayingSpot({ yardsToGoal, possessionTeamId, homeTeamId, awayTeamId }: GameStateValues): boolean {
  return (
    Number.isInteger(yardsToGoal) &&
    yardsToGoal >= 1 &&
    yardsToGoal < 100 &&
    (possessionTeamId === homeTeamId || possessionTeamId === awayTeamId)
  );
}

/** A Clock with time left, and a whole-second Duration within it. */
function isTimedDuration({ clockSecondsRemaining }: GameStateValues, elapsedClockSeconds: number): boolean {
  return (
    Number.isInteger(clockSecondsRemaining) &&
    clockSecondsRemaining > 0 &&
    Number.isInteger(elapsedClockSeconds) &&
    elapsedClockSeconds >= 0 &&
    elapsedClockSeconds <= clockSecondsRemaining
  );
}

/**
 * NFLRB 7-2, 7-3, 8-7 and 11-2: field position follows effective movement across every change of possession.
 * A failed fourth down awards the opponent the dead-ball spot (3-2-3(d)); any change of possession stops the Clock (4-4(i)).
 */
function adjudicateScrimmage(input: ScrimmageInput): RulebookResult {
  const { initialState, elapsedClockSeconds, driveContext, lastUsedPlayId } = input;
  const { down, yardsToDown, yardsToGoal, possessionTeamId, clockSecondsRemaining } = initialState;
  if (
    !isPlayingSpot(initialState) ||
    down === null ||
    yardsToDown === null ||
    !Number.isInteger(yardsToDown) ||
    yardsToDown < 1 ||
    yardsToDown > yardsToGoal
  )
    throw new RangeError('Invalid Initial Game State for scrimmage');
  if (initialState.clockRunStopStatus === 'expired' || !isTimedDuration(initialState, elapsedClockSeconds))
    throw new RangeError('Invalid Clock or Duration for scrimmage');

  const { events } = recordSinglePossessionAction(input);
  const opponent = possessionTeamId === initialState.homeTeamId ? initialState.awayTeamId : initialState.homeTeamId;
  const action = interpretAction({
    events,
    entry: 'snap',
    startingPlayType: input.startingPlayType,
    possessionTeamId,
    opposingTeamId: opponent,
    initialYardsToGoal: yardsToGoal,
  });
  const remaining = clockSecondsRemaining - elapsedClockSeconds;
  const finalTeam = action.endingPossessionTeamId;
  const facing = (team: TeamId, startYardsToGoal: number) =>
    team === possessionTeamId ? startYardsToGoal : 100 - startYardsToGoal;
  const stopYardsToGoal = yardsToGoal - action.movement;
  const newSeries = action.movement >= yardsToDown;
  const turnoverOnDowns = action.score === null && action.possessionChanges === 0 && !newSeries && down === 4;
  // 4-3-2(a): after a runner goes out of bounds the Clock restarts on the ready signal, so it is running at the next
  // snap, except after a change of possession, after the first half's two-minute warning, and in the last five minutes
  // of the second half. A Play lasts at most 10 seconds; a longer Duration means the Clock ran after the ready signal,
  // so the runner went out before the late window.
  const lateLimit = initialState.period === 'Q2' ? 120 : hasTwoMinuteWarning(initialState.period) ? 300 : -1;
  const outOfBoundsInLateWindow = remaining <= lateLimit && elapsedClockSeconds <= 10;
  const staysRunning =
    action.possessionChanges === 0 &&
    !turnoverOnDowns &&
    (action.ending === 'tackleInbounds' ||
      action.ending === 'kneel' ||
      action.ending === 'recoveryTackle' ||
      (action.ending === 'playerOutbounds' && !outOfBoundsInLateWindow));
  const clockAfter = remaining === 0 ? 'expired' : staysRunning ? 'running' : 'stopped';

  // A touchback awards the Team in possession its own 20 (NFLRB 7-3-2, 8-7-3, 11-6); the Yard Gain follows the award.
  const touchbackYardsToGoal = facing(finalTeam, 80);
  const assigned = assignGroups(action.groups, lastUsedPlayId);
  const last = assigned.length - 1;
  const plays = assigned.map(({ group, playId }, offset) =>
    parsePlay({
      ...initialState,
      playId,
      ...(offset === 0 ? nextDrivePlay(driveContext, possessionTeamId) : { driveNumber: null, playOrder: null }),
      possessionTeamId: group.possessionTeamId,
      playType: group.playType,
      mainPlayerId: group.mainPlayerId,
      relatedPlayerId: group.relatedPlayerId,
      relatedPlayerTeamId: group.relatedPlayerTeamId,
      yardGain: group.touchback ? yardsToGoal - touchbackYardsToGoal : group.yardGain,
      playDurationSeconds: offset === last ? elapsedClockSeconds : 0,
      clockRunStopAfterPlay: offset === last ? clockAfter : 'running',
    }),
  );
  const result = { plays, events: assigned.flatMap(({ events: rows }) => rows) };
  const endState: GameStateValues = {
    ...stateValues(initialState),
    clockSecondsRemaining: remaining,
    clockRunStopStatus: clockAfter,
  };

  if (action.score?.kind === 'touchdown') {
    if (facing(action.score.teamId, stopYardsToGoal) > 0)
      throw new RangeError('Touchdown movement must reach the opposing goal line');
    return { ...result, ...touchdownResult(endState, action.score.teamId) };
  }

  if (action.score?.kind === 'safety') {
    if (stopYardsToGoal < 100) throw new RangeError('Safety movement must reach the Possession Team’s goal line');
    const scored = { ...scoreScrimmage(endState, opponent, 2), yardsToGoal: 100 };
    // NFLRB 6-1-1: the scored-upon Team free-kicks from its 20. Kickoff Yards To Goal is the receiving Team's view.
    const nextPlaySetups = new Map<Play['playType'], GameStateValues>([
      [
        'kickoff',
        {
          ...scored,
          possessionTeamId: opponent,
          down: null,
          yardsToDown: null,
          yardsToGoal: 20,
          clockRunStopStatus: 'stopped',
        },
      ],
    ]);
    return { ...result, resultingState: scored, ...offering(nextPlaySetups) };
  }

  const nextScrimmage = scrimmagePlayTypes();
  if (action.ending === 'touchback')
    return {
      ...result,
      resultingState: awardSeries(endState, finalTeam, 80),
      allowedPlayTypes: nextScrimmage,
    };
  const spot = facing(finalTeam, stopYardsToGoal);
  if (spot < 1 || spot >= 100) throw new RangeError('Scrimmage movement crosses a goal line');
  // A change of possession gives whoever holds the ball at the end of the down a new series (NFLRB 7-3-1(c), 7-3-2(b)).
  if (action.possessionChanges > 0 || turnoverOnDowns) {
    return {
      ...result,
      resultingState: turnoverOnDowns
        ? awardSeries(endState, opponent, 100 - spot)
        : awardSeries(endState, finalTeam, spot),
      allowedPlayTypes: nextScrimmage,
    };
  }
  return {
    ...result,
    resultingState: {
      ...endState,
      down: newSeries ? 1 : down === 1 ? 2 : down === 2 ? 3 : 4,
      yardsToDown: newSeries ? Math.min(10, spot) : yardsToDown - action.movement,
      yardsToGoal: spot,
    },
    allowedPlayTypes: nextScrimmage,
  };
}

/** Offers exactly the Play Types the next-Play setups provide. */
function offering(nextPlaySetups: ReadonlyMap<Play['playType'], GameStateValues>) {
  return { allowedPlayTypes: new Set(nextPlaySetups.keys()), nextPlaySetups };
}

/** NFLRB 11-3-1: the scorer tries from the 15 for a kick or the 2 for a run or pass. */
function touchdownResult(endState: GameStateValues, scorer: TeamId) {
  const scored = { ...scoreScrimmage(endState, scorer, 6), possessionTeamId: scorer };
  return {
    resultingState: { ...scored, yardsToGoal: 0 },
    ...offering(
      new Map<Play['playType'], GameStateValues>([
        ['extraPoint', { ...scored, yardsToGoal: 15 }],
        ['twoPointConversion', { ...scored, yardsToGoal: 2 }],
      ]),
    ),
  };
}

/** First and 10, or first and goal inside the 10, for the Team awarded the ball. */
function awardSeries(state: GameStateValues, team: TeamId, yardsToGoal: number): GameStateValues {
  return { ...state, possessionTeamId: team, down: 1, yardsToDown: Math.min(10, yardsToGoal), yardsToGoal };
}

function scoreScrimmage(state: GameStateValues, scoringTeam: TeamId, points: 2 | 6): GameStateValues {
  return { ...addPoints(state, scoringTeam, points), down: null, yardsToDown: null };
}

/** The Team holding a Drive keeps its Try in that Drive; any other Try is a Transition Play (ADR-0003). */
function tryDrivePlay(context: DriveContext | undefined, team: TeamId) {
  if (!context || !Number.isInteger(context.lastDriveNumber) || context.lastDriveNumber < 0)
    throw new RangeError('A Try requires the last assigned Drive number');
  return context.active?.possessionTeamId === team
    ? nextDrivePlay(context, team)
    : { driveNumber: null, playOrder: null };
}

/** NFLRB 11-3: a Try is untimed and scores one (kick) or two (run or pass); then the scoring Team kicks (6-1-1, 6-1-6). */
function adjudicateTry(input: TryInput): RulebookResult {
  const { initialState, elapsedClockSeconds, driveContext, startingPlayType } = input;
  const { possessionTeamId, yardsToGoal, clockSecondsRemaining, clockRunStopStatus } = initialState;
  if (!isPlayingSpot(initialState) || initialState.down !== null || initialState.yardsToDown !== null)
    throw new RangeError('Invalid Initial Game State for an extra point or two-point conversion');
  if (
    !Number.isInteger(clockSecondsRemaining) ||
    clockSecondsRemaining < 0 ||
    clockRunStopStatus !== (clockSecondsRemaining === 0 ? 'expired' : 'stopped')
  )
    throw new RangeError('A Try starts with a stopped Clock, or an expired Clock at zero');
  if (elapsedClockSeconds !== 0) throw new RangeError('A Try is untimed and consumes no Game Clock time');

  const { events, identity } = recordSinglePossessionAction(input);
  const opponent = possessionTeamId === initialState.homeTeamId ? initialState.awayTeamId : initialState.homeTeamId;
  const attempt = interpretTry({
    events,
    tryType: startingPlayType,
    possessionTeamId,
    opposingTeamId: opponent,
    initialYardsToGoal: yardsToGoal,
  });
  const play = parsePlay({
    ...identity,
    ...tryDrivePlay(driveContext, possessionTeamId),
    possessionTeamId,
    playType: attempt.playType,
    mainPlayerId: attempt.mainPlayerId,
    relatedPlayerId: attempt.relatedPlayerId,
    relatedPlayerTeamId: attempt.relatedPlayerTeamId,
    yardGain: null,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: clockRunStopStatus,
  });
  const resultingState = addPoints(stateValues(initialState), possessionTeamId, attempt.points);
  const nextPlaySetups = freeKickSetups(resultingState, possessionTeamId);
  return {
    plays: [play],
    events,
    resultingState,
    ...offering(nextPlaySetups),
  };
}

function stateValues(state: GameStateValues): GameStateValues {
  const withIdentity: GameStateValues & Partial<Pick<GameState, 'playId' | 'gameStateSequence'>> = state;
  const { playId: _playId, gameStateSequence: _sequence, ...values } = withIdentity;
  return values;
}

function addPoints(state: GameStateValues, scoringTeam: TeamId, points: number): GameStateValues {
  return {
    ...state,
    homeScore: state.homeScore + (scoringTeam === state.homeTeamId ? points : 0),
    awayScore: state.awayScore + (scoringTeam === state.awayTeamId ? points : 0),
  };
}

/**
 * After a score the scorer free-kicks from its own 35 (NFLRB 6-1-1(b)) and may declare an onside kick (6-1-6).
 * A Kickoff state carries the receiving Team; an Onside Kick state carries the kicking Team.
 */
/** Kickoff Yards To Goal is the receiving Team's view of the kick spot; an Onside Kick keeps the kicking Team's view. */
function freeKickSetups(
  state: GameStateValues,
  kickingTeam: TeamId,
  receiverYardsToGoal = 35,
): ReadonlyMap<Play['playType'], GameStateValues> {
  const receivingTeam = kickingTeam === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
  const freeKick = { ...state, down: null, yardsToDown: null, clockRunStopStatus: 'stopped' as const };
  return new Map<Play['playType'], GameStateValues>([
    ['kickoff', { ...freeKick, possessionTeamId: receivingTeam, yardsToGoal: receiverYardsToGoal }],
    ['onsideKick', { ...freeKick, possessionTeamId: kickingTeam, yardsToGoal: 100 - receiverYardsToGoal }],
  ]);
}

/** Clash places new unblocked Field Goal attempts seven yards behind the line, never behind the kicking Team's 1. */
const fieldGoalKickSpot = (yardsToGoal: number) => Math.min(yardsToGoal + 7, 99);

/**
 * Free kicks (NFLRB 6-1, 6-2) and scrimmage kicks (9, 10, 11-4), with returns adjudicated like scrimmage movement.
 * Every kick ends with a stopped Clock (4-4(a), 4-4(i)) and a new series for the Team awarded the ball (7-3).
 */
function adjudicateKick(input: FreeKickInput | ScrimmageKickInput): RulebookResult {
  const { initialState, elapsedClockSeconds, lastUsedPlayId, startingPlayType: kind } = input;
  const { possessionTeamId: start, yardsToGoal, clockSecondsRemaining } = initialState;
  const freeKick = kind === 'kickoff' || kind === 'onsideKick';
  if (
    !isPlayingSpot(initialState) ||
    initialState.homeTeamId === initialState.awayTeamId ||
    (freeKick
      ? initialState.down !== null || initialState.yardsToDown !== null || initialState.clockRunStopStatus !== 'stopped'
      : initialState.down === null ||
        initialState.yardsToDown === null ||
        initialState.yardsToDown > yardsToGoal ||
        initialState.clockRunStopStatus === 'expired')
  )
    throw new RangeError(`Invalid Initial Game State for a ${kind}`);
  if (lastUsedPlayId === 0 && yardsToGoal !== 35) throw new RangeError('Invalid Kickoff origin');
  if (!isTimedDuration(initialState, elapsedClockSeconds))
    throw new RangeError(`Invalid Clock or Duration for a ${kind}`);

  const { events } = recordSinglePossessionAction(input);
  const opponent = start === initialState.homeTeamId ? initialState.awayTeamId : initialState.homeTeamId;
  const action = interpretAction({
    events,
    entry: kind,
    possessionTeamId: start,
    opposingTeamId: opponent,
    initialYardsToGoal: yardsToGoal,
  });
  const firstTouch = action.kick?.firstTouch;
  if (kind === 'kickoff' && firstTouch === 'unknown') throw new RangeError('New Kickoff requires kickFirstTouch');
  if (
    kind === 'kickoff' &&
    action.ending === 'touchback' &&
    firstTouch === 'outsideLandingZone' &&
    elapsedClockSeconds !== 0
  )
    throw new RangeError('A direct Kickoff touchback does not consume Game Clock time');
  if (kind === 'kickoff' && action.ending === 'fairCatch' && elapsedClockSeconds !== 0)
    throw new RangeError('A Kickoff fair catch does not start the Game Clock');
  if (action.ending === 'fieldGoalGood' && elapsedClockSeconds > 5)
    throw new RangeError('A successful Field Goal runs at most five seconds off the Game Clock');

  const remaining = clockSecondsRemaining - elapsedClockSeconds;
  const clockAfter = remaining === 0 ? 'expired' : 'stopped';
  const facing = (team: TeamId, startYardsToGoal: number) =>
    team === start ? startYardsToGoal : 100 - startYardsToGoal;
  const spotYardsToGoal = (action.kick?.returnFromGoalLine ? 0 : yardsToGoal) - action.movement;
  const assigned = assignGroups(action.groups, lastUsedPlayId);
  const last = assigned.length - 1;
  // Kickoff and Onside Kick are Transition Plays outside Drives (ADR-0003); Punt and Field Goal belong to the Drive.
  const drive = freeKick ? { driveNumber: null, playOrder: null } : nextDrivePlay(driveContextOf(input), start);
  const plays = assigned.map(({ group, playId }, offset) =>
    parsePlay({
      ...initialState,
      playId,
      ...(offset === 0 ? drive : { driveNumber: null, playOrder: null }),
      possessionTeamId: group.possessionTeamId,
      playType: group.playType,
      mainPlayerId: group.mainPlayerId,
      relatedPlayerId: group.relatedPlayerId,
      relatedPlayerTeamId: group.relatedPlayerTeamId,
      // 11-4-1: a good Field Goal records the distance from the kick spot through the 10-yard end zone.
      yardGain:
        group.playType === 'fumble'
          ? group.yardGain
          : group.ending === 'fieldGoalGood'
            ? fieldGoalKickSpot(yardsToGoal) + 10
            : null,
      playDurationSeconds: offset === last ? elapsedClockSeconds : 0,
      clockRunStopAfterPlay: offset === last ? clockAfter : 'running',
    }),
  );
  const result = { plays, events: assigned.flatMap(({ events: rows }) => rows) };
  const endState: GameStateValues = {
    ...stateValues(initialState),
    clockSecondsRemaining: remaining,
    clockRunStopStatus: clockAfter,
  };
  return {
    ...result,
    ...settleKick(action, { kind, start, opponent, yardsToGoal, spotYardsToGoal, facing, endState }),
  };
}

function settleKick(
  action: ActionInterpretation<Event>,
  context: {
    kind: 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal';
    start: TeamId;
    opponent: TeamId;
    yardsToGoal: number;
    spotYardsToGoal: number;
    facing: (team: TeamId, startYardsToGoal: number) => number;
    endState: GameStateValues;
  },
): Pick<RulebookResult, 'resultingState' | 'allowedPlayTypes' | 'nextPlaySetups'> {
  const { kind, start, opponent, yardsToGoal, spotYardsToGoal, facing, endState } = context;
  if (action.score?.kind === 'touchdown') {
    if (facing(action.score.teamId, spotYardsToGoal) > 0)
      throw new RangeError('Touchdown movement must reach the opposing goal line');
    return touchdownResult(endState, action.score.teamId);
  }
  if (action.score?.kind === 'fieldGoal') {
    // 11-4-6: the Team scored upon receives the next free kick.
    const scored = { ...addPoints(endState, start, 3), down: null, yardsToDown: null };
    const nextPlaySetups = freeKickSetups(scored, start);
    return { resultingState: scored, ...offering(nextPlaySetups) };
  }
  const award = (team: TeamId, awardedYardsToGoal: number) => {
    if (!Number.isInteger(awardedYardsToGoal) || awardedYardsToGoal < 1 || awardedYardsToGoal >= 100)
      throw new RangeError('Kick movement crosses a goal line');
    return { resultingState: awardSeries(endState, team, awardedYardsToGoal), allowedPlayTypes: scrimmagePlayTypes() };
  };
  switch (action.ending) {
    case 'touchback':
      // 6-1-5 and 11-6-3: a free-kick touchback awards the 20 after landing-zone contact or from midfield, else the 35.
      if (kind === 'kickoff')
        return award(start, yardsToGoal === 50 || action.kick?.firstTouch === 'landingZone' ? 80 : 65);
      // 11-6: a punt touchback awards the receiving Team its 20.
      return award(opponent, 80);
    case 'fieldGoalMissed':
      // 11-4-2: the receivers take the ball at the spot of the kick, or at their 20 when the kick was inside it.
      return award(opponent, Math.min(80, 100 - fieldGoalKickSpot(yardsToGoal)));
    case 'continues':
      throw new RangeError('A Rulebook action cannot end inside a return');
    default:
      return award(action.endingPossessionTeamId, facing(action.endingPossessionTeamId, spotYardsToGoal));
  }
}

const isPenaltyEvent = (event: { eventName: string }) => penaltyEventNames.has(event.eventName);

/** Renumber one Play's Events from 1 and mark its first and last. */
function renumber(events: readonly Event[], playId: Play['playId']): Event[] {
  return events.map((event, index) =>
    parseEvent({
      ...event,
      playId,
      eventOrder: index + 1,
      isPlayStart: index === 0,
      isPlayEnd: index === events.length - 1,
    }),
  );
}

/** The Penalty Play's summary: the possession Team's fouler as Main Player, the opposing fouler as Related Player. */
function foulerSummary(flags: readonly Event[], possessionTeamId: TeamId) {
  let mainPlayerId: PlayerId | null = null;
  let related: { relatedPlayerId: PlayerId; relatedPlayerTeamId: TeamId } | null = null;
  for (const flag of flags) {
    const player = flag.mainPlayerId ?? flag.relatedPlayerId;
    const team = flag.mainPlayerId !== null ? flag.possessionTeamId : flag.relatedPlayerTeamId;
    if (player === null || team === null) continue;
    if (team === possessionTeamId) mainPlayerId = player;
    else related = { relatedPlayerId: player, relatedPlayerTeamId: team };
  }
  return { mainPlayerId, ...(related ?? { relatedPlayerId: null, relatedPlayerTeamId: null }) };
}

/**
 * The Down after an accepted distance penalty (NFLRB 14-1-2). After a change of possession during the down, the Team
 * holding the ball has first-and-10 (Item 6). A Team B foul gives first-and-10 except the Item 5 exceptions; otherwise
 * the Down stays unless the distance reaches the line to gain (Items 1, 4, 5, 7). The line to gain stays where it was
 * (Item 3). No supported Foul Name carries loss of Down (Item 2).
 */
function downAfterEnforcement(
  state: GameStateValues,
  context: { yards: number; possessionChanged: boolean; foulByOffense: boolean; keepsDown: boolean },
): Pick<GameStateValues, 'down' | 'yardsToDown' | 'yardsToGoal'> {
  const yardsToGoal = state.yardsToGoal - context.yards;
  if (!Number.isInteger(yardsToGoal) || yardsToGoal < 1 || yardsToGoal >= 100)
    throw new RangeError('Enforcement crosses a goal line; record the half-distance yards actually enforced (14-2-1)');
  const firstAndTen = { down: 1 as const, yardsToDown: Math.min(10, yardsToGoal), yardsToGoal };
  if (state.down === null || state.yardsToDown === null) throw new RangeError('Enforcement requires a scrimmage Down');
  if (context.possessionChanged || (!context.foulByOffense && !context.keepsDown)) return firstAndTen;
  const yardsToDown = state.yardsToDown - context.yards;
  return yardsToDown <= 0 ? firstAndTen : { down: state.down, yardsToDown, yardsToGoal };
}

/**
 * Applies recorded penalty dispositions (NFLRB 14). A foul that replays the Down, including a foul before the snap, an
 * accepted foul that cancels the action, or offsetting fouls (14-1-2-Item 8), is one Penalty Play holding the whole
 * history. A declined foul leaves the action's own records. Tack-on enforcement after an action that stands is a
 * separate Penalty Play with zero Duration (ADR-0004). Every enforcement stops the Clock (4-3-2(e)).
 */
function adjudicatePenalties(input: RulebookInput): RulebookResult {
  const reading = readPenalties(input);
  const { action, offset, returnCancelled } = reading;
  // The Down is replayed before the snap, after offsetting fouls, or when the action is cancelled (14-1-2, 14-4).
  return !action.length || offset || (action.some(event => !event.isRecorded) && !returnCancelled)
    ? replayDown(reading)
    : standThenEnforce(reading);
}

/** Checks the penalty Events and the accepted flag, and returns the facts both enforcement paths use. */
function readPenalties(input: RulebookInput) {
  const { initialState, lastUsedPlayId, startingPlayType: kind } = input;
  const { leagueId, seasonId, gameId, homeTeamId, awayTeamId, possessionTeamId: start } = initialState;
  const other = (team: TeamId) => (team === homeTeamId ? awayTeamId : homeTeamId);
  const playId = (lastUsedPlayId + 1) as Play['playId'];
  const events = input.events.map(event => parseEvent({ ...event, leagueId, seasonId, gameId, playId }));
  if (
    new Set(events.map(event => event.eventId)).size !== events.length ||
    events.some(
      (event, index) =>
        event.eventOrder !== index + 1 ||
        event.isPlayStart !== (index === 0) ||
        event.isPlayEnd !== (index === events.length - 1),
    )
  )
    throw new RangeError('Invalid Event identity, order, or boundary');

  const action = events.filter(event => !isPenaltyEvent(event));
  const flags = events.filter(event => event.eventName === 'flag');
  const outcomes = events.filter(event => isPenaltyEvent(event) && event.eventName !== 'flag');
  checkPenaltyOutcomes(
    flags.length,
    outcomes.map(event => event.eventName),
  );
  if (outcomes.at(-1) !== events.at(-1)) throw new RangeError('The final penalty outcome must end the action');
  const accepted = outcomes.find(event => event.eventName === 'penaltyAccepted');
  const offset = outcomes.some(event => event.eventName === 'penaltiesOffset');
  const scrimmageKick = kind === 'punt' || kind === 'fieldGoal';
  const association = accepted
    ? associateAcceptedFlag({
        events,
        accepted,
        opposingTeamOf: other,
        ...(input.acceptedFlagIndex === undefined ? {} : { acceptedFlagIndex: input.acceptedFlagIndex }),
      })
    : undefined;
  if (association === 'ambiguous')
    throw new RangeError('Both flags fit the enforcement; identify the accepted flag by its Event position');
  if (accepted && !association) throw new RangeError('Enforcement yard direction disagrees with fouling Team');
  checkFlagLocations({
    flags,
    accepted: accepted ? [accepted] : [],
    ...(association ? { acceptedFlag: association.flag } : {}),
  });
  // 14-1-1 and spec Q9: a spot foul moves the ball from the foul spot its flag records.
  const actionStart = { possessionTeamId: start, yardsToGoal: initialState.yardsToGoal };
  const enforcedYards = (from: { possessionTeamId: TeamId; yardsToGoal: number }) => {
    if (!accepted || !association) return accepted?.eventYards ?? 0;
    if (accepted.eventDetails === 'spotFoul')
      return from.yardsToGoal - spotFoulYardsToGoal({ flag: association.flag, accepted, actionStart });
    if (accepted.eventDetails === 'kickEndOrFoulSpot')
      return (
        from.yardsToGoal -
        kickEndOrFoulSpotYardsToGoal({
          events,
          flag: association.flag,
          accepted,
          foulingTeamId: association.foulingTeamId,
          actionStart,
        })
      );
    return accepted.eventYards ?? 0;
  };
  const keepsDown = association ? keepsDownForDefense(String(association.flag.eventDetails), { scrimmageKick }) : false;

  // A spot foul during a return that stands: the return after the foul is cancelled and the ball goes back from the
  // foul spot (14-1-1). Only return movement after the foul may be cancelled.
  const cancelledIds = new Set(action.filter(event => !event.isRecorded).map(event => event.eventId));
  const firstCancelled = action.find(event => !event.isRecorded);
  const returnCancelled =
    locatesFoul(accepted?.eventDetails) &&
    association !== undefined &&
    firstCancelled !== undefined &&
    action[0]?.isRecorded === true &&
    action.slice(action.indexOf(firstCancelled)).every(event => !event.isRecorded) &&
    firstCancelled.eventOrder > association.flag.eventOrder;
  if (returnCancelled) {
    const cancelled = action.filter(event => !event.isRecorded);
    if (
      !cancelled[0]?.eventName.endsWith('Return') ||
      cancelled.some(
        event =>
          !event.eventName.endsWith('Return') &&
          !['tackleInbounds', 'tackleAssist', 'playerOutbounds'].includes(event.eventName),
      )
    )
      throw new RangeError('A spot foul may cancel only the return movement after the foul');
  }
  return {
    input,
    kind,
    start,
    other,
    playId,
    events,
    action,
    flags,
    accepted,
    offset,
    association,
    enforcedYards,
    keepsDown,
    cancelledIds,
    returnCancelled,
  };
}

/** One Penalty Play holding the whole history; the Down, extra point, two-point conversion or free kick is replayed. */
function replayDown({
  input,
  kind,
  start,
  other,
  playId,
  events,
  action,
  flags,
  accepted,
  offset,
  association,
  enforcedYards,
  keepsDown,
}: ReturnType<typeof readPenalties>): RulebookResult {
  const { initialState, elapsedClockSeconds } = input;
  const conversion = kind === 'extraPoint' || kind === 'twoPointConversion';
  if (!accepted && !offset) throw new RangeError('Cancelled action Events require an accepted or offsetting foul');
  if (action.some(event => event.isRecorded))
    throw new RangeError('A foul that replays the Down cancels every action Event');
  if (accepted?.eventDetails === 'tackOn')
    throw new RangeError('A replayed Down is enforced from the previous spot or the spot of the foul');
  if (accepted?.eventDetails === 'kickEndOrFoulSpot')
    throw new RangeError('kickEndOrFoulSpot requires the Punt to stand (NFLRB 9-5-1-Item 4)');
  const freeKick = kind === 'kickoff' || kind === 'onsideKick';
  if (accepted?.eventDetails === 'spotFoul' && freeKick)
    throw new RangeError('A replayed free kick is enforced from the previous spot (NFLRB 14-5-2-Item 1)');
  if (!action.length && elapsedClockSeconds !== 0)
    throw new RangeError('A foul before the snap takes no Game Clock time');
  if (conversion && elapsedClockSeconds !== 0)
    throw new RangeError('An extra point or two-point conversion is untimed (NFLRB 4-3-2(h))');
  if (action.length && (kind === 'extraPoint' || kind === 'twoPointConversion'))
    interpretTry({ events: action, tryType: kind, possessionTeamId: start, opposingTeamId: other(start) });
  else if (action.length) {
    const entry = kind === 'rush' || kind === 'pass' ? 'snap' : kind;
    if (
      entry === 'interception' ||
      entry === 'fumble' ||
      entry === 'penalty' ||
      entry === 'extraPoint' ||
      entry === 'twoPointConversion'
    )
      throw new RangeError(`Unsupported Rulebook starting Play Type: ${kind}`);
    interpretAction({ events: action, entry, possessionTeamId: start, opposingTeamId: other(start) });
  }
  if (accepted && accepted.possessionTeamId !== start)
    throw new RangeError('penaltyAccepted has incorrect pre-Event possession');
  const before = initialState.clockSecondsRemaining;
  if (
    !Number.isInteger(elapsedClockSeconds) ||
    elapsedClockSeconds < 0 ||
    elapsedClockSeconds > before ||
    (before === 0 && !conversion)
  )
    throw new RangeError('Invalid Clock or Duration for a penalty');
  const remaining = before - elapsedClockSeconds;
  const foulByOffense = association ? association.foulingTeamId === start : false;
  const clockAfter: 'expired' | 'stopped' = remaining === 0 ? 'expired' : 'stopped';
  const yards = enforcedYards({ possessionTeamId: start, yardsToGoal: initialState.yardsToGoal });
  const play = parsePlay({
    ...initialState,
    playId,
    ...(freeKick
      ? { driveNumber: null, playOrder: null }
      : conversion
        ? tryDrivePlay(driveContextOf(input), start)
        : nextDrivePlay(driveContextOf(input), start)),
    possessionTeamId: start,
    playType: 'penalty',
    ...foulerSummary(offset ? flags : association ? [association.flag] : [], start),
    yardGain: yards,
    playDurationSeconds: elapsedClockSeconds,
    clockRunStopAfterPlay: clockAfter,
  });
  const after = { ...stateValues(initialState), clockSecondsRemaining: remaining, clockRunStopStatus: clockAfter };
  if (conversion && remaining === 0) {
    if (initialState.down !== null || initialState.clockRunStopStatus !== 'expired')
      throw new RangeError('A cancelled attempt at 0:00 requires an expired conversion state');
    return {
      plays: [play],
      events: renumber(events, playId),
      resultingState: after,
      ...offering(freeKickSetups(after, start)),
    };
  }
  if (conversion) {
    // 11-3-3: the attempt is replayed. Team A may enforce from the spot it attempted from or from the other
    // option's spot; each setup applies the recorded yards to its own spot.
    const nextPlaySetups = conversionSetups(after, start, kind, initialState.yardsToGoal, yards);
    return {
      plays: [play],
      events: renumber(events, playId),
      resultingState: nextPlaySetups.get(kind) ?? [...nextPlaySetups.values()][0] ?? after,
      ...offering(nextPlaySetups),
    };
  }
  if (freeKick) {
    // 6-1-3: the free kick is replayed from the enforced kick spot, kept in each kick's own view.
    // Yards favor the free kick's Possession Team: the receivers on a Kickoff, the kickers on an Onside Kick.
    const receiverYardsToGoal =
      kind === 'onsideKick' ? 100 - (initialState.yardsToGoal - yards) : initialState.yardsToGoal - yards;
    if (receiverYardsToGoal < 1 || receiverYardsToGoal >= 100) throw new RangeError('Enforcement crosses a goal line');
    const kicker = kind === 'onsideKick' ? start : other(start);
    const nextPlaySetups = freeKickSetups({ ...after, clockRunStopStatus: 'stopped' }, kicker, receiverYardsToGoal);
    return {
      plays: [play],
      events: renumber(events, playId),
      resultingState: nextPlaySetups.get(kind === 'onsideKick' ? 'onsideKick' : 'kickoff') ?? after,
      ...offering(nextPlaySetups),
    };
  }
  const down = offset
    ? {}
    : downAfterEnforcement(initialState, { yards, possessionChanged: false, foulByOffense, keepsDown });
  return {
    plays: [play],
    events: renumber(events, playId),
    resultingState: { ...after, ...down },
    allowedPlayTypes: scrimmagePlayTypes(),
  };
}

/** The action stands. A declined foul stays in its Play; a tack-on acceptance becomes its own Penalty Play. */
function standThenEnforce({
  input,
  kind,
  start,
  other,
  playId,
  events,
  action,
  accepted,
  association,
  enforcedYards,
  keepsDown,
  cancelledIds,
}: ReturnType<typeof readPenalties>): RulebookResult {
  const { initialState } = input;
  const lastAction = action.at(-1);
  const separate = accepted
    ? events.filter(
        event =>
          event === accepted || (event.eventName === 'flag' && lastAction && event.eventOrder > lastAction.eventOrder),
      )
    : [];
  if (accepted?.eventDetails === 'scrimmage')
    throw new RangeError('Previous-spot enforcement cancels the action; record its Events as cancelled');
  const stripped = renumber(
    action.map(event => parseEvent({ ...event, isRecorded: true })),
    playId,
  );
  const standing = adjudicateAction({ ...input, events: stripped } as RulebookInput);
  // At expiry a standing action keeps its original result, including any required conversion at its usual spots.
  const margin = possessionScoreMargin(standing.resultingState);
  const decidingTurnover =
    accepted !== undefined &&
    input.initialState.period === 'OT' &&
    !cancelledIds.size &&
    input.initialState.homeScore !== input.initialState.awayScore &&
    margin !== 0 &&
    (!standing.allowedPlayTypes.has('extraPoint') || !conversionCanChangeWinner(margin)) &&
    standing.events.some(event => event.eventName === 'possessionChange') &&
    overtimeReadyToDecide(input, standing);
  const dropsEnforcement =
    accepted !== undefined && (standing.resultingState.clockSecondsRemaining === 0 || decidingTurnover);
  const kept = dropsEnforcement
    ? events.filter(event => event !== accepted && event !== association?.flag)
    : events.filter(event => !separate.includes(event));
  const raw = dropsEnforcement ? standing : cancelReturn(standing, cancelledIds, input);
  const rows = raw.plays.map(play => raw.events.filter(event => event.playId === play.playId));
  // Each kept flag or decline follows the action Event it was recorded after.
  for (const penalty of kept.filter(isPenaltyEvent)) {
    const preceding = [...kept.slice(0, kept.indexOf(penalty))].reverse().find(event => !isPenaltyEvent(event));
    const rowIndex = preceding ? rows.findIndex(row => row.some(event => event.eventId === preceding.eventId)) : 0;
    const row = rows[rowIndex] ?? [];
    // Keep later penalty Events after earlier ones that follow the same action Event.
    let at = preceding ? row.findIndex(event => event.eventId === preceding.eventId) + 1 : 0;
    while (row[at] && isPenaltyEvent(row[at] as Event)) at++;
    const anchored = [...row.slice(0, at), penalty, ...row.slice(at)];
    rows[rowIndex] = anchored;
  }
  const renumbered = rows.map((row, index) => renumber(row, raw.plays[index]?.playId ?? playId));
  for (const row of renumbered) {
    const final = [...row].reverse().find(event => isPenaltyEvent(event) && event.eventName !== 'flag');
    if (final && final !== row.at(-1)) throw new RangeError('The final penalty outcome must end its Play');
  }
  const result = { ...raw, events: renumbered.flat() };
  if (!accepted || !association) return result;

  const lastPlay = raw.plays.at(-1);
  const state = raw.resultingState;
  if (!lastPlay) throw new RangeError('Enforcement requires an action Play');
  if (raw.allowedPlayTypes.has('extraPoint') || state.down === null)
    return enforceAfterScore({ raw, result, separate, accepted, association, lastPlay, other, dropsEnforcement });
  const holder = renumbered
    .at(-1)
    ?.reduce(
      (team, event) => (event.eventName === 'possessionChange' && event.isRecorded ? other(team) : team),
      lastPlay.possessionTeamId,
    );
  if (holder !== state.possessionTeamId || accepted.possessionTeamId !== holder)
    throw new RangeError('Tack-on enforcement requires the Team holding the ball at the end of the action');
  if (dropsEnforcement) return result;
  const possessionChanged = kind === 'kickoff' || holder !== start;
  const foulByOffense = association.foulingTeamId === holder;
  const yards = enforcedYards(state);
  // A flag before the action's last Event is a foul during the down; a later one is a dead-ball foul after it.
  const duringDown = lastAction !== undefined && association.flag.eventOrder < lastAction.eventOrder;
  const down =
    duringDown && !possessionChanged && (foulByOffense || keepsDown) && initialState.yardsToDown !== null
      ? // 14-1-2-Items 1 and 5: the Down of the play just run is repeated unless the ball reaches the original line to gain.
        downAfterEnforcement(
          {
            ...state,
            down: initialState.down,
            yardsToDown: state.yardsToGoal - (initialState.yardsToGoal - initialState.yardsToDown),
          },
          { yards, possessionChanged, foulByOffense, keepsDown },
        )
      : // 14-4-9: after a dead-ball foul the Down counts (14-1-2-Item 4 for Team A, Items 5 and 6 otherwise).
        downAfterEnforcement(state, { yards, possessionChanged, foulByOffense, keepsDown });
  const first = raw.plays[0];
  const clockAfter = 'stopped';
  const enforcementId = (lastPlay.playId + 1) as Play['playId'];
  if (enforcementId >= 999) throw new RangeError('Invalid last used Play ID');
  const enforcement = parsePlay({
    ...initialState,
    playId: enforcementId,
    // A tack-on without a change of possession stays in the Drive; post-turnover enforcement has none (ADR-0004).
    ...(!possessionChanged && raw.plays.length === 1 && first?.driveNumber !== null && first?.playOrder != null
      ? { driveNumber: first.driveNumber, playOrder: first.playOrder + 1 }
      : { driveNumber: null, playOrder: null }),
    possessionTeamId: holder,
    playType: 'penalty',
    ...foulerSummary([association.flag], holder),
    yardGain: yards,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: clockAfter,
  });
  return {
    enforcementInitialState: { ...state, clockRunStopStatus: clockAfter },
    plays: [...raw.plays, enforcement],
    events: [...result.events, ...renumber(separate, enforcementId)],
    resultingState: { ...state, ...down, clockRunStopStatus: clockAfter },
    allowedPlayTypes: scrimmagePlayTypes(),
  };
}

/**
 * Setups for an extra point or two-point conversion after enforcement (11-3-3): the attempted option from the spot it
 * was attempted from, any other from its own spot (11-3-1: the 15 for a kick, the 2 for a run or pass). An option whose
 * enforced spot would cross a goal line is not offered.
 */
function conversionSetups(
  state: GameStateValues,
  team: TeamId,
  attempted: 'extraPoint' | 'twoPointConversion' | null,
  attemptedYardsToGoal: number,
  yards: number,
): ReadonlyMap<Play['playType'], GameStateValues> {
  const setups = new Map<Play['playType'], GameStateValues>();
  for (const [type, standard] of [
    ['extraPoint', 15],
    ['twoPointConversion', 2],
  ] as const) {
    // The recorded yards were enforced for the attempted option. Applied to another spot, a gain is limited to half
    // the distance to the goal (14-2-1).
    const yardsToGoal =
      type === attempted ? attemptedYardsToGoal - yards : standard - Math.min(yards, Math.floor(standard / 2));
    if (yardsToGoal >= 1 && yardsToGoal < 100)
      setups.set(type, { ...state, possessionTeamId: team, down: null, yardsToDown: null, yardsToGoal });
  }
  if (!setups.size) throw new RangeError('Enforcement crosses a goal line');
  return setups;
}

/**
 * NFLRB 14-2-3 and 11-3-3: a foul during a down that scores, with the score standing, is enforced on the next Play: a
 * touchdown's extra point or two-point conversion, or the free kick after any other score. It is a separate untimed
 * Penalty Play, recorded `tackOn`, whose Possession Team is the Team that next has the ball.
 */
function enforceAfterScore({
  raw,
  result,
  separate,
  accepted,
  association,
  lastPlay,
  other,
  dropsEnforcement,
}: {
  raw: RulebookResult;
  result: RulebookResult;
  separate: readonly Event[];
  accepted: Event;
  association: { flag: Event; foulingTeamId: TeamId };
  lastPlay: Play;
  other: (team: TeamId) => TeamId;
  dropsEnforcement: boolean;
}): RulebookResult {
  if (accepted.eventDetails !== 'tackOn')
    throw new RangeError('Enforcement after a score is recorded as tackOn on the next Play (NFLRB 14-2-3)');
  const state = raw.resultingState;
  const touchdown = raw.allowedPlayTypes.has('extraPoint') || raw.allowedPlayTypes.has('twoPointConversion');
  const setups = raw.nextPlaySetups;
  const kickoff = setups?.get('kickoff');
  const nextTeam = touchdown ? state.possessionTeamId : kickoff?.possessionTeamId;
  if (!nextTeam || (!touchdown && !kickoff)) throw new RangeError('A score must offer its next Play');
  if (accepted.possessionTeamId !== nextTeam)
    throw new RangeError('penaltyAccepted after a score belongs to the Team that next has the ball');
  if (dropsEnforcement) return result;
  const yards = accepted.eventYards ?? 0;
  const before = touchdown ? (setups?.get('extraPoint') ?? setups?.get('twoPointConversion')) : kickoff;
  if (!before) throw new RangeError('A score must offer its next Play');
  const nextPlaySetups = touchdown
    ? conversionSetups(before, nextTeam, null, 15, yards)
    : freeKickSetups(before, other(nextTeam), before.yardsToGoal - yards);
  if (
    !touchdown &&
    ((nextPlaySetups.get('kickoff')?.yardsToGoal ?? 0) < 1 ||
      (nextPlaySetups.get('kickoff')?.yardsToGoal ?? 100) >= 100)
  )
    throw new RangeError('Enforcement crosses a goal line');
  const enforcementId = (lastPlay.playId + 1) as Play['playId'];
  if (enforcementId >= 999) throw new RangeError('Invalid last used Play ID');
  // The scoring Team keeps a touchdown's Drive for the extra point or two-point conversion; enforcement before a free
  // kick belongs to no Drive (ADR-0003, ADR-0004).
  const drive =
    touchdown && lastPlay.possessionTeamId === nextTeam && lastPlay.driveNumber !== null && lastPlay.playOrder !== null
      ? { driveNumber: lastPlay.driveNumber, playOrder: lastPlay.playOrder + 1 }
      : { driveNumber: null, playOrder: null };
  const enforcement = parsePlay({
    ...lastPlay,
    playId: enforcementId,
    ...drive,
    possessionTeamId: nextTeam,
    playType: 'penalty',
    ...foulerSummary([association.flag], nextTeam),
    yardGain: yards,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: 'stopped',
  });
  return {
    enforcementInitialState: { ...before, clockRunStopStatus: 'stopped' },
    plays: [...raw.plays, enforcement],
    events: [...result.events, ...renumber(separate, enforcementId)],
    resultingState: state,
    ...offering(nextPlaySetups),
  };
}

/**
 * Marks the return Events after a spot foul as cancelled in an action adjudicated as fully run. The ball stays where
 * the recorded Events left it, and the Play's net Yard Gain counts only recorded movement.
 */
function cancelReturn(result: RulebookResult, cancelledIds: ReadonlySet<number>, input: RulebookInput): RulebookResult {
  if (!cancelledIds.size) return result;
  const [play] = result.plays;
  if (!play || result.plays.length !== 1) throw new RangeError('A cancelled return must stay in one action Play');
  const events = result.events.map(event =>
    cancelledIds.has(event.eventId) ? parseEvent({ ...event, isRecorded: false }) : event,
  );
  const returned = events
    .filter(event => !event.isRecorded && event.eventName.endsWith('Return'))
    .reduce((total, event) => total + (event.eventYards ?? 0), 0);
  const yardsToGoal = result.resultingState.yardsToGoal + returned;
  if (yardsToGoal < 1 || yardsToGoal >= 100) throw new RangeError('The cancelled return leaves the ball off the field');
  const { initialState, startingPlayType: kind } = input;
  const opposing =
    initialState.possessionTeamId === initialState.homeTeamId ? initialState.awayTeamId : initialState.homeTeamId;
  const net =
    play.yardGain === null
      ? null
      : (interpretAction({
          events,
          entry: kind === 'punt' || kind === 'fieldGoal' ? kind : 'snap',
          possessionTeamId: initialState.possessionTeamId,
          opposingTeamId: opposing,
          initialYardsToGoal: initialState.yardsToGoal,
        }).groups[0]?.yardGain ?? null);
  return {
    ...result,
    plays: [parsePlay({ ...play, yardGain: net })],
    events,
    resultingState: { ...result.resultingState, yardsToGoal, yardsToDown: Math.min(10, yardsToGoal) },
  };
}

function driveContextOf(input: RulebookInput): DriveContext | undefined {
  return 'driveContext' in input ? input.driveContext : undefined;
}
