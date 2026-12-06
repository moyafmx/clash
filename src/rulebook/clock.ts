import type { ClockEventName } from '../event-interpretation.ts';
import { type GameState, parseEvent, parsePlay, type TeamId } from '../football-entities.ts';
import { conversionCanChangeWinner, overtimeReadyToDecide, possessionScoreMargin } from './overtime.ts';
import { freeKickSetups, offering, stateValues } from './shared.ts';
import type { GameStateValues, RegulationPeriod, RulebookInput, RulebookResult } from './types.ts';

export type RegulationSetup = {
  openingReceiver: TeamId;
  lengths: Record<RegulationPeriod, number>;
  overtimeReceiver: () => TeamId;
};

export type ClockRecord = {
  result: RulebookResult;
  state: GameStateValues;
  lastUsedPlayId: number;
  group: { driveNumber: number; playOrder: number } | null;
};

export function hasTwoMinuteWarning(period: GameState['period']): boolean {
  return period === 'Q2' || period === 'Q4' || period === 'OT';
}

export function atRunningWarning(state: GameStateValues): boolean {
  return (
    hasTwoMinuteWarning(state.period) && state.clockRunStopStatus === 'running' && state.clockSecondsRemaining === 120
  );
}

export function timeoutTeams(result: RulebookResult): ReadonlySet<TeamId> {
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

export function offerTimeout(result: RulebookResult): RulebookResult {
  const teams = timeoutTeams(result);
  const allowedPlayTypes = new Set(result.allowedPlayTypes);
  allowedPlayTypes.delete('clock');
  if (teams.size) allowedPlayTypes.add('clock');
  return { ...result, timeoutTeams: teams, allowedPlayTypes };
}

export function stopClock(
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

export function closeRegulation(record: ClockRecord, game: RegulationSetup, elapsed: number): RulebookResult {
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

export function closeOvertime(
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

export function closeAction(input: RulebookInput, result: RulebookResult, game: RegulationSetup): RulebookResult {
  const { period, clockSecondsRemaining: startClockSeconds } = input.initialState;
  const endClockSeconds = startClockSeconds - input.elapsedClockSeconds;
  const overtime = period === 'OT';
  const warning = hasTwoMinuteWarning(period) && startClockSeconds > 120 && endClockSeconds <= 120;
  const last = result.plays.at(-1);
  if (!last) return result;
  const { resultingState, allowedPlayTypes } = result;
  const conversionPending = allowedPlayTypes.has('extraPoint');
  const freeKickPending = allowedPlayTypes.has('kickoff');
  const margin = possessionScoreMargin(resultingState);
  const deciding = overtime && overtimeReadyToDecide(input, result);
  const conversionOmitted =
    conversionPending &&
    (period === 'Q4' || (overtime && (deciding || endClockSeconds === 0))) &&
    !conversionCanChangeWinner(margin);
  const overtimeEnds =
    overtime && (endClockSeconds === 0 || (deciding && margin !== 0)) && (!conversionPending || conversionOmitted);
  if (warning && endClockSeconds === 0)
    throw new RangeError('A live Play cannot cross the warning and expire the Period');
  if (!overtimeEnds && !warning && (endClockSeconds > 0 || (conversionPending && !conversionOmitted))) return result;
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
    clockSecondsRemaining: endClockSeconds,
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
