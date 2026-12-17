import {
  type Event,
  FINAL_STATE_PLAY_ID,
  type GameState,
  type Play,
  parseEvent,
  type TeamId,
} from '../football-entities.ts';
import type { DriveContext, GameStateValues, RulebookInput } from './types.ts';

export function recordSinglePossessionAction({ initialState, events: actionEvents, lastUsedPlayId }: RulebookInput) {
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

export function scrimmagePlayTypes(): ReadonlySet<Play['playType']> {
  return new Set(['rush', 'pass', 'punt', 'fieldGoal']);
}

export function nextDrivePlay(context: DriveContext | undefined, team: TeamId) {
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
export function assignGroups<G extends { events: readonly Event[] }>(groups: readonly G[], lastUsedPlayId: number) {
  return groups.map((group, offset) => {
    const playId = lastUsedPlayId + 1 + offset;
    if (playId >= FINAL_STATE_PLAY_ID) throw new RangeError('Invalid last used Play ID');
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
export function isPlayingSpot({ yardsToGoal, possessionTeamId, homeTeamId, awayTeamId }: GameStateValues): boolean {
  return (
    Number.isInteger(yardsToGoal) &&
    yardsToGoal >= 1 &&
    yardsToGoal < 100 &&
    (possessionTeamId === homeTeamId || possessionTeamId === awayTeamId)
  );
}

/** A Clock with time left, and a whole-second Duration within it. */
export function isTimedDuration({ clockSecondsRemaining }: GameStateValues, elapsedClockSeconds: number): boolean {
  return (
    Number.isInteger(clockSecondsRemaining) &&
    clockSecondsRemaining > 0 &&
    Number.isInteger(elapsedClockSeconds) &&
    elapsedClockSeconds >= 0 &&
    elapsedClockSeconds <= clockSecondsRemaining
  );
}

/** Offers exactly the Play Types the next-Play setups provide. */
export function offering(nextPlaySetups: ReadonlyMap<Play['playType'], GameStateValues>) {
  return { allowedPlayTypes: new Set(nextPlaySetups.keys()), nextPlaySetups };
}

/** NFLRB 11-3-1: the scorer attempts from the 15 for a kick or the 2 for a run or pass. */
export function touchdownResult(endState: GameStateValues, scorer: TeamId) {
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
export function awardSeries(state: GameStateValues, team: TeamId, yardsToGoal: number): GameStateValues {
  return { ...state, possessionTeamId: team, down: 1, yardsToDown: Math.min(10, yardsToGoal), yardsToGoal };
}

export function scoreScrimmage(state: GameStateValues, scoringTeam: TeamId, points: 2 | 6): GameStateValues {
  return { ...addPoints(state, scoringTeam, points), down: null, yardsToDown: null };
}

/** The Team holding a Drive keeps its Conversion in that Drive; any other Conversion is a Transition Play (ADR-0003). */
export function conversionDrivePlay(context: DriveContext | undefined, team: TeamId) {
  if (!context || !Number.isInteger(context.lastDriveNumber) || context.lastDriveNumber < 0)
    throw new RangeError('A Conversion requires the last assigned Drive number');
  return context.active?.possessionTeamId === team
    ? nextDrivePlay(context, team)
    : { driveNumber: null, playOrder: null };
}

export function stateValues(state: GameStateValues): GameStateValues {
  const withIdentity: GameStateValues & Partial<Pick<GameState, 'playId' | 'gameStateSequence'>> = state;
  const { playId: _playId, gameStateSequence: _sequence, ...values } = withIdentity;
  return values;
}

export function addPoints(state: GameStateValues, scoringTeam: TeamId, points: number): GameStateValues {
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
export function freeKickSetups(
  state: GameStateValues,
  kickingTeam: TeamId,
  receiverYardsToGoal = 35,
): ReadonlyMap<Play['playType'], GameStateValues> {
  const receivingTeam = opposingTeamOf(state, kickingTeam);
  const freeKick = { ...state, down: null, yardsToDown: null, clockRunStopStatus: 'stopped' as const };
  return new Map<Play['playType'], GameStateValues>([
    ['kickoff', { ...freeKick, possessionTeamId: receivingTeam, yardsToGoal: receiverYardsToGoal }],
    ['onsideKick', { ...freeKick, possessionTeamId: kickingTeam, yardsToGoal: 100 - receiverYardsToGoal }],
  ]);
}

export function driveContextOf(input: RulebookInput): DriveContext | undefined {
  return 'driveContext' in input ? input.driveContext : undefined;
}

/** The Game's other Team. */
export function opposingTeamOf(
  { homeTeamId, awayTeamId }: Pick<GameStateValues, 'homeTeamId' | 'awayTeamId'>,
  teamId: TeamId,
): TeamId {
  return teamId === homeTeamId ? awayTeamId : homeTeamId;
}
