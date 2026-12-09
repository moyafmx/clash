// The Rulebook's public entry points: createRulebook and adjudicatePlay. Internals live in ./rulebook/:
// types (inputs and results), action (dispatch by starting Play Type), scrimmage, kicks, conversions,
// penalties (replayed Downs and stand-then-enforce), clock (Clock stops, Period and Game ends),
// overtime (overtime decisions) and shared (Game State and next-Play setup helpers).
import { type Game, type Play, parseGameState, type TeamId } from './football-entities.ts';
import { adjudicateAction } from './rulebook/action.ts';
import {
  atRunningWarning,
  closeAction,
  closeOvertime,
  closeRegulation,
  hasTwoMinuteWarning,
  offerTimeout,
  REGULATION_PERIOD_SECONDS,
  reachesTwoMinuteWarning,
  stopClock,
  TIMEOUTS_PER_HALF,
  TWO_MINUTE_WARNING_SECONDS,
  timeoutTeams,
} from './rulebook/clock.ts';
import { adjudicateWithoutInjuries } from './rulebook/injuries.ts';
import { checkOvertimeHistory, OVERTIME_PERIOD_SECONDS, OVERTIME_TIMEOUTS } from './rulebook/overtime.ts';
import { adjudicatePenalties, isPenaltyEvent } from './rulebook/penalties.ts';
import { scrimmagePlayTypes, stateValues } from './rulebook/shared.ts';
import type {
  DriveContext,
  GameStateValues,
  OvertimeHistory,
  RegulationPeriod,
  RulebookInput,
  RulebookResult,
} from './rulebook/types.ts';

export type { RulebookInput, RulebookResult } from './rulebook/types.ts';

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
  firstPeriodSeconds = REGULATION_PERIOD_SECONDS,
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
    lengths.Q2 <= TWO_MINUTE_WARNING_SECONDS ||
    lengths.Q4 <= TWO_MINUTE_WARNING_SECONDS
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
    homeTimeouts: TIMEOUTS_PER_HALF,
    awayTimeouts: TIMEOUTS_PER_HALF,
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
            state.clockSecondsRemaining !== OVERTIME_PERIOD_SECONDS ||
            state.clockRunStopStatus !== 'stopped' ||
            state.yardsToGoal !== 35 ||
            state.homeScore !== state.awayScore ||
            state.homeTimeouts !== OVERTIME_TIMEOUTS ||
            state.awayTimeouts !== OVERTIME_TIMEOUTS ||
            (overtimeReceiver !== undefined && state.possessionTeamId !== overtimeReceiver)
          )
            throw new RangeError('Overtime must open with its Kickoff at 10:00');
        }
      }
      return adjudicateWithoutInjuries(input, action => {
        const result = closeAction(action, adjudicatePlay(action), setup);
        return result.regulationEnd === 'tied' ? result : offerTimeout(result);
      });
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
      const startClockSeconds = state.clockSecondsRemaining;
      const running = state.clockRunStopStatus === 'running';
      const warningPeriod = hasTwoMinuteWarning(state.period);
      if (input.kind === 'warning') {
        if (!warningPeriod || !running || startClockSeconds < TWO_MINUTE_WARNING_SECONDS)
          throw new RangeError(
            'A between-Play Two-Minute Warning requires a running Q2, Q4 or OT Clock at or above 2:00',
          );
        return offerTimeout(stopClock(record, ['twoMinuteWarning'], startClockSeconds - TWO_MINUTE_WARNING_SECONDS));
      }
      if (input.kind === 'timeout') {
        const { callingTeamId, elapsedClockSeconds } = input;
        if (
          !timeoutTeams(result).has(callingTeamId) ||
          !Number.isInteger(elapsedClockSeconds) ||
          elapsedClockSeconds < 0 ||
          (!running && elapsedClockSeconds !== 0) ||
          elapsedClockSeconds >= startClockSeconds ||
          (running && reachesTwoMinuteWarning(state.period, startClockSeconds, startClockSeconds - elapsedClockSeconds))
        )
          throw new RangeError('Timeout is unavailable at this Clock or for the calling Team');
        return offerTimeout(stopClock(record, ['timeout'], elapsedClockSeconds, callingTeamId));
      }
      if (input.kind === 'overtimeEnd') {
        if (
          state.period !== 'OT' ||
          !Number.isInteger(input.elapsedClockSeconds) ||
          input.elapsedClockSeconds < 0 ||
          input.elapsedClockSeconds > startClockSeconds ||
          (input.elapsedClockSeconds > 0 && (!running || input.elapsedClockSeconds !== startClockSeconds))
        )
          throw new RangeError('Invalid supplied overtime closure');
        return closeOvertime(record, input.elapsedClockSeconds, input.outcome);
      }
      if (
        (startClockSeconds > 0 && (!running || (warningPeriod && startClockSeconds >= TWO_MINUTE_WARNING_SECONDS))) ||
        result.allowedPlayTypes.has('extraPoint')
      )
        throw new RangeError(
          'Period cannot close before a pending warning, required Conversion, or running Clock expiry',
        );
      if (state.period === 'OT') {
        return closeOvertime(record, startClockSeconds);
      }
      const closed = closeRegulation(record, setup, startClockSeconds);
      return closed.regulationEnd === 'tied' ? closed : offerTimeout(closed);
    },
  };
}

export function adjudicatePlay(input: RulebookInput): RulebookResult {
  if (!Number.isInteger(input.lastUsedPlayId) || input.lastUsedPlayId < 0 || input.lastUsedPlayId >= 998)
    throw new RangeError('Invalid last used Play ID');
  if (input.lastUsedPlayId === 0 && (input.startingPlayType !== 'kickoff' || input.initialState.period !== 'Q1'))
    throw new RangeError('The opening Play must be a Q1 Kickoff');
  if (input.events.some(isPenaltyEvent)) return adjudicatePenalties(input);
  return adjudicateAction(input);
}
