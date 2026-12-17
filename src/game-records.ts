import {
  type Event,
  FINAL_STATE_PLAY_ID,
  type GameState,
  type Play,
  type Player,
  type PlayerGameStats,
  type PlayerInjury,
  type PlayerSidelineStats,
  SNAP_START_EVENTS,
  sameGame,
  type TeamGameStats,
  withoutInjuries,
} from './football-entities.ts';
import {
  checkEvents,
  checkGameStates,
  checkPlays,
  type GameStateRecords,
  type PlayContext,
  type PlayTiming,
  periodLengths,
} from './record-checks.ts';
import {
  crossesTwoMinuteWarning,
  hasTwoMinuteWarning,
  reachesTwoMinuteWarning,
  TIMEOUTS_PER_HALF,
  TWO_MINUTE_WARNING_SECONDS,
} from './rulebook/clock.ts';
import { OVERTIME_PERIOD_SECONDS, OVERTIME_TIMEOUTS } from './rulebook/overtime.ts';
import { opposingTeamOf } from './rulebook/shared.ts';

export type GameOutcome = Pick<Play, 'playId'> & Omit<PlayContext, 'initialState' | 'mayOmitRegulationTry'>;
export type GameRecords = GameStateRecords & {
  events: readonly Event[];
  /** Each Player's Sideline Stats in the Game, for Players with at least one snap. */
  sidelineStats: readonly PlayerSidelineStats[];
  /** The Game's injuries, with their Weeks out; empty when no Player was hurt. */
  injuries: readonly PlayerInjury[];
  players: readonly Player[];
  outcomes?: readonly GameOutcome[];
};
/** A Game's records with `isComplete` from its final Game State (`FINAL_STATE_PLAY_ID`) and each Kickoff's receiving Team. */
export function gameRecords(stored: Omit<GameRecords, 'isComplete' | 'kickoffReceivingTeamIds'>): GameRecords {
  return {
    ...stored,
    isComplete: stored.states.some(state => state.playId === FINAL_STATE_PLAY_ID),
    kickoffReceivingTeamIds: new Map(
      stored.plays.filter(play => play.playType === 'kickoff').map(play => [play.playId, play.possessionTeamId]),
    ),
  };
}

export interface GameStatsResult {
  players: PlayerGameStats[];
  teams: TeamGameStats[];
}
export type GameStatsCalculator = (input: GameRecords) => GameStatsResult | Promise<GameStatsResult>;

interface PlayTimelineEntry extends PlayTiming<GameState> {
  readonly followingState: GameState | undefined;
  readonly events: readonly Event[];
}

export interface GameTimeline {
  readonly plays: readonly PlayTimelineEntry[];
  readonly states: readonly GameState[];
}

/** Validate a Game and return its timeline. Supplied outcomes describe Rulebook adjudication. */
export function checkGameRecords(input: GameRecords): GameTimeline {
  // checkEvents validates injury Events; every other check reads only the Events the Rulebook adjudicates.
  const events = withoutInjuries(input.events);
  checkGameStates({ ...input, events });
  const { game, plays, players } = input;
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const stateByPlay = new Map(states.map((state, index) => [state.playId, { state, next: states[index + 1] }]));
  const playById = new Map<number, Play>(plays.map(play => [play.playId, play]));
  const situations = plays.map(play => {
    const link = stateByPlay.get(play.playId);
    if (!link) throw new RangeError('Missing Initial Game State');
    return {
      gameId: play.gameId,
      playId: play.playId,
      initialYardsToGoal: link.state.yardsToGoal,
      endingYardsToGoal: link.next?.yardsToGoal,
    };
  });
  const outcomes = checkEvents({ games: [game], players, plays, events: input.events, situations });
  const eventsByPlay = new Map<number, Event[]>();
  for (const event of events) {
    const group = eventsByPlay.get(event.playId);
    if (group) group.push(event);
    else eventsByPlay.set(event.playId, [event]);
  }
  for (const group of eventsByPlay.values()) group.sort((a, b) => a.eventOrder - b.eventOrder);
  checkSidelineStats(input, eventsByPlay);
  const contexts = outcomes.map(outcome => {
    const link = stateByPlay.get(outcome.playId);
    const play = playById.get(outcome.playId);
    if (!link || !play) throw new RangeError('Missing Initial Game State or Play');
    const { state: initialState, next } = link;
    const actions = eventsByPlay.get(play.playId)?.filter(event => event.isRecorded) ?? [];
    const nextPlay = next && playById.get(next.playId);
    const implicitOutcome =
      outcome.touchdownTeamId === null &&
      ((play.playType === 'fieldGoal' &&
        actions.some(e => e.eventName === 'fieldGoalMissed') &&
        !actions.some(e => e.eventName === 'possessionChange')) ||
        ((play.playType === 'rush' || play.playType === 'pass') &&
          initialState.down === 4 &&
          play.yardGain !== null &&
          initialState.yardsToDown !== null &&
          play.yardGain < initialState.yardsToDown &&
          !actions.some(e => e.eventName === 'possessionChange')));
    // Next-state possession supplies the Rulebook's implicit award, not an invented Event.
    const adjudicated = implicitOutcome && next && !['kickoff', 'onsideKick'].includes(nextPlay?.playType ?? '');
    const homeMargin = initialState.homeScore - initialState.awayScore;
    const margin = initialState.possessionTeamId === initialState.homeTeamId ? homeMargin : -homeMargin;
    return {
      initialState,
      ...(initialState.period === 'Q4' && (margin > 0 || margin <= -3) && { mayOmitRegulationTry: true as const }),
      possessionTeamIdAfterPlay: adjudicated ? next.possessionTeamId : outcome.possessionTeamIdAfterEvents,
      touchdownTeamId: outcome.touchdownTeamId,
    };
  });
  if (input.outcomes) {
    const supplied = new Map<number, GameOutcome>(input.outcomes.map(outcome => [outcome.playId, outcome]));
    if (supplied.size !== plays.length || input.outcomes.length !== plays.length)
      throw new RangeError('Expected exactly one outcome per Play');
    for (const context of contexts) {
      const outcome = supplied.get(context.initialState.playId);
      if (!outcome || outcome.touchdownTeamId !== context.touchdownTeamId)
        throw new RangeError('Touchdown/conversion context disagrees with Events');
      if (outcome.possessionTeamIdAfterPlay !== context.possessionTeamIdAfterPlay)
        throw new RangeError('Supplied possession disagrees with Play outcome');
    }
  }
  const timeline = checkPlays({ plays, contexts, events }).map(timing => ({
    ...timing,
    followingState: stateByPlay.get(timing.play.playId)?.next,
    events: eventsByPlay.get(timing.play.playId) ?? [],
  }));
  const scoringNames = ['touchdown', 'fieldGoalGood', 'extraPointGood', 'twoPointConversionGood', 'safety'];
  const warningPeriods = new Set<GameState['period']>();
  let enteredOvertime = false;
  for (const [index, entry] of timeline.entries()) {
    const { initialState: initial, followingState: next, play, events: actionEvents, endClock } = entry;
    const nextPlay = timeline[index + 1]?.play;
    if (play.playType === 'clock') {
      const priorCrossing =
        timeline[index - 1 - Number(timeline[index - 1]?.play.playDurationSeconds === 0)]?.startClock;
      checkClockTransition(entry, timeline[index - 1], nextPlay, warningPeriods, priorCrossing, periodLengths(game));
    }
    if (!next) continue;
    if (initial.period !== 'OT' && next.period === 'OT') {
      if (initial.period !== 'Q4' || actionEvents[0]?.eventName !== 'endOfRegulation')
        throw new RangeError('Overtime must follow a tied End of Regulation');
      enteredOvertime = true;
    }
    if (enteredOvertime && next.playId === FINAL_STATE_PLAY_ID) {
      if (actionEvents[0]?.eventName !== 'endOfOvertime' || actionEvents.at(-1)?.eventName !== 'endOfGame')
        throw new RangeError('A completed overtime Game requires End of Overtime and End of Game');
      if (endClock > 0 && next.homeScore === next.awayScore)
        throw new RangeError('Overtime cannot finish tied with time remaining');
    }
    if (
      play.playType === 'penalty' &&
      entry.startClock === 0 &&
      (nextPlay?.playType !== 'clock' || next.homeScore !== initial.homeScore || next.awayScore !== initial.awayScore)
    )
      throw new RangeError('A cancelled attempt at 0:00 must close the Period without changing the score');
    if (
      play.playType !== 'clock' &&
      (next.homeTimeouts !== initial.homeTimeouts || next.awayTimeouts !== initial.awayTimeouts)
    )
      throw new RangeError('Timeout balances cannot change during an ordinary Play');
    const nextEvent = timeline[index + 1]?.events[0];
    const linkedWarning =
      nextPlay?.playType === 'penalty' &&
      next.period === initial.period &&
      next.clockSecondsRemaining === endClock &&
      timeline[index + 2]?.events[0]?.eventName === 'twoMinuteWarning';
    const warningDue =
      hasTwoMinuteWarning(initial.period) &&
      (crossesTwoMinuteWarning(initial.period, entry.startClock, endClock) ||
        (play.clockRunStopAfterPlay === 'running' &&
          endClock >= TWO_MINUTE_WARNING_SECONDS &&
          (next.period !== initial.period || next.clockSecondsRemaining <= TWO_MINUTE_WARNING_SECONDS)));
    if (
      play.playType !== 'clock' &&
      warningDue &&
      !warningPeriods.has(initial.period) &&
      nextEvent?.eventName !== 'twoMinuteWarning' &&
      !(initial.period === 'OT' && nextEvent?.eventName === 'endOfOvertime') &&
      !linkedWarning
    )
      throw new RangeError('The Two-Minute Warning must be recorded before the next action');
    if (
      actionEvents.some(e => !e.isRecorded && scoringNames.includes(e.eventName)) &&
      !actionEvents.some(e => e.isRecorded && scoringNames.includes(e.eventName)) &&
      (next.homeScore !== initial.homeScore || next.awayScore !== initial.awayScore)
    )
      throw new RangeError('Cancelled scoring Events cannot change the score');
    if (timeline[index + 1]?.continuation) continue;
    if (next.playId === FINAL_STATE_PLAY_ID) {
      const context = contexts.find(c => c.initialState.playId === play.playId);
      if (next.possessionTeamId !== context?.possessionTeamIdAfterPlay)
        throw new RangeError('Final possession disagrees with last Play outcome');
      if (
        next.period !== initial.period ||
        next.clockSecondsRemaining !== endClock ||
        next.clockRunStopStatus !== play.clockRunStopAfterPlay
      )
        throw new RangeError('Final Clock disagrees with last Play outcome');
    } else if (next.period === initial.period) {
      if (
        play.clockRunStopAfterPlay === 'running'
          ? next.clockSecondsRemaining > endClock
          : next.clockSecondsRemaining !== endClock
      )
        throw new RangeError(`${play.clockRunStopAfterPlay} Clock continuity disagrees with prior Play`);
    }
  }
  return { plays: timeline, states };
}

function checkClockTransition(
  { initialState: state, followingState: next, play, events, endClock }: PlayTimelineEntry,
  previous: PlayTimelineEntry | undefined,
  nextPlay: Play | undefined,
  warningPeriods: Set<GameState['period']>,
  precedingLiveStart: number | undefined,
  periodSeconds: ReturnType<typeof periodLengths>,
) {
  const event = events[0];
  const startsNewPeriod =
    previous &&
    previous.initialState.period !== state.period &&
    previous.play.playType === 'clock' &&
    previous.events.some(e => e.eventName === 'endOfQuarter' || e.eventName === 'halftime') &&
    state.clockRunStopStatus === 'stopped';
  const continuesClock =
    previous &&
    previous.initialState.period === state.period &&
    state.clockSecondsRemaining === previous.endClock &&
    state.clockRunStopStatus === previous.play.clockRunStopAfterPlay;
  if (
    !event ||
    !previous ||
    (!startsNewPeriod && !continuesClock) ||
    (play.playDurationSeconds > 0 && state.clockRunStopStatus !== 'running') ||
    play.clockRunStopAfterPlay === 'running'
  )
    throw new RangeError('Clock Play must start at the preceding Play’s ending Clock');

  const sameDrive = previous.play.driveNumber !== null && previous.play.possessionTeamId === play.possessionTeamId;
  const postScore =
    previous.events.some(e => e.isRecorded && ['fieldGoalGood', 'safety'].includes(e.eventName)) ||
    previous.play.playType === 'extraPoint' ||
    previous.play.playType === 'twoPointConversion' ||
    (previous.play.playType === 'penalty' && previous.startClock === 0);
  const closingDrive = ['endOfHalf', 'endOfRegulation', 'endOfOvertime'].includes(event.eventName);
  const belongsToDrive = sameDrive && !postScore && !closingDrive;
  if (belongsToDrive !== (play.driveNumber !== null))
    throw new RangeError('Clock Play Drive must match the continuing offensive series');

  if (next && (next.homeScore !== state.homeScore || next.awayScore !== state.awayScore))
    throw new RangeError('Clock Play cannot change the score');
  if (event.eventName === 'timeout' || event.eventName === 'twoMinuteWarning') {
    if (endClock <= 0 || (next && next.period !== state.period))
      throw new RangeError('A Timeout or warning must stop a positive Clock in the same Period');
    if (event.eventName === 'twoMinuteWarning') {
      if (
        !hasTwoMinuteWarning(state.period) ||
        warningPeriods.has(state.period) ||
        (play.playDurationSeconds > 0
          ? endClock !== TWO_MINUTE_WARNING_SECONDS
          : endClock > TWO_MINUTE_WARNING_SECONDS || (precedingLiveStart ?? 0) <= TWO_MINUTE_WARNING_SECONDS)
      )
        throw new RangeError('Invalid Two-Minute Warning timing');
      warningPeriods.add(state.period);
    } else if (
      state.clockRunStopStatus === 'running' &&
      reachesTwoMinuteWarning(state.period, state.clockSecondsRemaining, endClock)
    ) {
      throw new RangeError('A Timeout cannot preempt the Two-Minute Warning');
    }
    const chargedTeam =
      event.eventName !== 'timeout'
        ? null
        : event.eventDetails === 'possessionTeam'
          ? state.possessionTeamId
          : opposingTeamOf(state, state.possessionTeamId);
    const home = state.homeTimeouts - Number(chargedTeam === state.homeTeamId);
    const away = state.awayTimeouts - Number(chargedTeam === state.awayTeamId);
    if (home < 0 || away < 0 || (next && (next.homeTimeouts !== home || next.awayTimeouts !== away)))
      throw new RangeError('Clock Play timeout balances disagree with the calling Team');
    if (
      next &&
      nextPlay &&
      !['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].includes(nextPlay.playType) &&
      (next.possessionTeamId !== state.possessionTeamId ||
        next.down !== state.down ||
        next.yardsToDown !== state.yardsToDown ||
        next.yardsToGoal !== state.yardsToGoal)
    )
      throw new RangeError('A Timeout or warning cannot change the situation');
    return;
  }

  const complete = events.at(-1)?.eventName === 'endOfGame';
  const nextPeriod = state.period === 'Q1' ? 'Q2' : state.period === 'Q2' ? 'Q3' : state.period === 'Q3' ? 'Q4' : null;
  const expected =
    state.period === 'Q2'
      ? 'endOfHalf'
      : state.period === 'Q4'
        ? 'endOfRegulation'
        : state.period === 'OT'
          ? 'endOfOvertime'
          : 'endOfQuarter';
  if (
    event.eventName !== expected ||
    (state.period !== 'OT' && endClock !== 0) ||
    (state.period === 'Q4' && complete !== (state.homeScore !== state.awayScore)) ||
    (complete ? next?.playId !== FINAL_STATE_PLAY_ID : next?.playId === FINAL_STATE_PLAY_ID) ||
    (nextPeriod && next && next.period !== nextPeriod) ||
    (state.period === 'Q4' && !complete && next && next.period !== 'OT') ||
    (state.period === 'OT' && !complete && next)
  )
    throw new RangeError('Clock Play does not close the recorded Period or Game');
  if (!next) return;
  if (
    nextPeriod &&
    (next.clockRunStopStatus !== 'stopped' ||
      next.clockSecondsRemaining <= 0 ||
      next.clockSecondsRemaining !== periodSeconds[nextPeriod])
  )
    throw new RangeError('The next Period must start with its full, stopped Clock');
  if (
    state.period === 'Q2' &&
    (next.homeTimeouts !== TIMEOUTS_PER_HALF ||
      next.awayTimeouts !== TIMEOUTS_PER_HALF ||
      (nextPlay && !['kickoff', 'onsideKick', 'penalty', 'clock'].includes(nextPlay.playType)))
  )
    throw new RangeError('Halftime must reset both Team timeout balances and set up a free kick');
  if (
    (state.period === 'Q1' || state.period === 'Q3') &&
    belongsToDrive &&
    (next.possessionTeamId !== state.possessionTeamId ||
      next.down !== state.down ||
      next.yardsToDown !== state.yardsToDown ||
      next.yardsToGoal !== state.yardsToGoal)
  )
    throw new RangeError('The same Drive carries its situation across a quarter boundary');
  if (state.period === 'Q4' && next.period === 'OT') {
    if (next.homeTimeouts !== OVERTIME_TIMEOUTS || next.awayTimeouts !== OVERTIME_TIMEOUTS)
      throw new RangeError('Overtime must start with two timeouts per Team');
    if (
      nextPlay?.playType !== 'kickoff' ||
      next.clockSecondsRemaining !== OVERTIME_PERIOD_SECONDS ||
      next.clockRunStopStatus !== 'stopped' ||
      next.yardsToGoal !== 35
    )
      throw new RangeError('Overtime must start with a Kickoff and a stopped 10:00 Clock');
  } else if (
    state.period !== 'Q2' &&
    (next.homeTimeouts !== state.homeTimeouts || next.awayTimeouts !== state.awayTimeouts)
  ) {
    throw new RangeError('Timeout balances must carry through the Clock Play');
  }
}

/** Players on Field per Team on every action counted in Snap Counts. */
const PLAYERS_PER_SIDE = 11;

/**
 * The Sideline Stats fit the Game: each Team's Snap Counts add up to 11 per action counted, the Plays that start with
 * a Snap, kickoff, or onside kick, and none passes that number; each Team's Receiving First Downs and Fourth Down
 * Conversions equal its Passing ones; each Player appears once, on his own Team.
 */
function checkSidelineStats(
  input: Pick<GameRecords, 'game' | 'plays' | 'players' | 'sidelineStats'>,
  eventsByPlay: ReadonlyMap<number, readonly Event[]>,
): void {
  const { game, sidelineStats } = input;
  const actions = input.plays.filter(play =>
    SNAP_START_EVENTS.has(eventsByPlay.get(play.playId)?.[0]?.eventName ?? ''),
  ).length;
  const teamOf = new Map(input.players.map(player => [player.playerId, player.teamId]));
  const seen = new Set<string>();
  const totals = new Map([
    [game.homeTeamId, 0],
    [game.awayTeamId, 0],
  ]);
  // Passing minus receiving, per Team: every completion credits one passer and one receiver.
  const unmatched = new Map([
    [game.homeTeamId, { firstDowns: 0, fourthDowns: 0 }],
    [game.awayTeamId, { firstDowns: 0, fourthDowns: 0 }],
  ]);
  for (const count of sidelineStats) {
    if (!sameGame(count, game)) throw new RangeError('Sideline Stats belong to another Game');
    const total = totals.get(count.teamId);
    if (total === undefined || teamOf.get(count.playerId) !== count.teamId)
      throw new RangeError(`Sideline Stats of ${count.playerId} are not on his Team in this Game`);
    if (seen.has(count.playerId)) throw new RangeError(`${count.playerId} has two rows of Sideline Stats`);
    seen.add(count.playerId);
    if (count.snaps > actions)
      throw new RangeError(`${count.playerId} has ${count.snaps} snaps, more than the ${actions} actions`);
    totals.set(count.teamId, total + count.snaps);
    const team = unmatched.get(count.teamId);
    if (team) {
      team.firstDowns += count.passFirstDowns - count.receivingFirstDowns;
      team.fourthDowns += count.passFourthDownConversions - count.receivingFourthDownConversions;
    }
  }
  for (const [teamId, { firstDowns, fourthDowns }] of unmatched)
    if (firstDowns !== 0 || fourthDowns !== 0)
      throw new RangeError(`${teamId}'s Receiving First Downs or Fourth Down Conversions differ from its Passing ones`);
  for (const [teamId, total] of totals)
    if (total !== PLAYERS_PER_SIDE * actions)
      throw new RangeError(`${teamId}'s Snap Counts add up to ${total}, not 11 per action (${actions})`);
}
