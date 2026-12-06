import { type ActionInterpretation, interpretAction } from '../event-interpretation.ts';
import { type Event, parsePlay, type TeamId } from '../football-entities.ts';
import {
  addPoints,
  assignGroups,
  awardSeries,
  driveContextOf,
  freeKickSetups,
  isPlayingSpot,
  isTimedDuration,
  nextDrivePlay,
  offering,
  opposingTeamOf,
  recordSinglePossessionAction,
  scrimmagePlayTypes,
  stateValues,
  touchdownResult,
} from './shared.ts';
import type { FreeKickInput, GameStateValues, RulebookResult, ScrimmageKickInput } from './types.ts';

/** Clash places new unblocked Field Goal attempts seven yards behind the line, never behind the kicking Team's 1. */
export const fieldGoalKickSpot = (yardsToGoal: number) => Math.min(yardsToGoal + 7, 99);

/**
 * Free kicks (NFLRB 6-1, 6-2) and scrimmage kicks (9, 10, 11-4), with returns adjudicated like scrimmage movement.
 * Every kick ends with a stopped Clock (4-4(a), 4-4(i)) and a new series for the Team awarded the ball (7-3).
 */
export function adjudicateKick(input: FreeKickInput | ScrimmageKickInput): RulebookResult {
  const { initialState, elapsedClockSeconds, lastUsedPlayId, startingPlayType } = input;
  const { possessionTeamId, yardsToGoal, clockSecondsRemaining } = initialState;
  const freeKick = startingPlayType === 'kickoff' || startingPlayType === 'onsideKick';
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
    throw new RangeError(`Invalid Initial Game State for a ${startingPlayType}`);
  if (lastUsedPlayId === 0 && yardsToGoal !== 35) throw new RangeError('Invalid Kickoff origin');
  if (!isTimedDuration(initialState, elapsedClockSeconds))
    throw new RangeError(`Invalid Clock or Duration for a ${startingPlayType}`);

  const { events } = recordSinglePossessionAction(input);
  const opposingTeamId = opposingTeamOf(initialState, possessionTeamId);
  const action = interpretAction({
    events,
    entry: startingPlayType,
    possessionTeamId,
    opposingTeamId,
    initialYardsToGoal: yardsToGoal,
  });
  const firstTouch = action.kick?.firstTouch;
  if (startingPlayType === 'kickoff' && firstTouch === 'unknown')
    throw new RangeError('New Kickoff requires kickFirstTouch');
  if (
    startingPlayType === 'kickoff' &&
    action.ending === 'touchback' &&
    firstTouch === 'outsideLandingZone' &&
    elapsedClockSeconds !== 0
  )
    throw new RangeError('A direct Kickoff touchback does not consume Game Clock time');
  if (startingPlayType === 'kickoff' && action.ending === 'fairCatch' && elapsedClockSeconds !== 0)
    throw new RangeError('A Kickoff fair catch does not start the Game Clock');
  if (action.ending === 'fieldGoalGood' && elapsedClockSeconds > 5)
    throw new RangeError('A successful Field Goal runs at most five seconds off the Game Clock');

  const endClockSeconds = clockSecondsRemaining - elapsedClockSeconds;
  const clockAfter = endClockSeconds === 0 ? 'expired' : 'stopped';
  const facing = (team: TeamId, startYardsToGoal: number) =>
    team === possessionTeamId ? startYardsToGoal : 100 - startYardsToGoal;
  const spotYardsToGoal = (action.kick?.returnFromGoalLine ? 0 : yardsToGoal) - action.movement;
  const assigned = assignGroups(action.groups, lastUsedPlayId);
  const last = assigned.length - 1;
  // Kickoff and Onside Kick are Transition Plays outside Drives (ADR-0003); Punt and Field Goal belong to the Drive.
  const drive = freeKick
    ? { driveNumber: null, playOrder: null }
    : nextDrivePlay(driveContextOf(input), possessionTeamId);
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
  const result = { plays, events: assigned.flatMap(({ events }) => events) };
  const endState: GameStateValues = {
    ...stateValues(initialState),
    clockSecondsRemaining: endClockSeconds,
    clockRunStopStatus: clockAfter,
  };
  return {
    ...result,
    ...settleKick(action, {
      startingPlayType,
      possessionTeamId,
      opposingTeamId,
      yardsToGoal,
      spotYardsToGoal,
      facing,
      endState,
    }),
  };
}

export function settleKick(
  action: ActionInterpretation<Event>,
  context: {
    startingPlayType: 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal';
    possessionTeamId: TeamId;
    opposingTeamId: TeamId;
    yardsToGoal: number;
    spotYardsToGoal: number;
    facing: (team: TeamId, startYardsToGoal: number) => number;
    endState: GameStateValues;
  },
): Pick<RulebookResult, 'resultingState' | 'allowedPlayTypes' | 'nextPlaySetups'> {
  const { startingPlayType, possessionTeamId, opposingTeamId, yardsToGoal, spotYardsToGoal, facing, endState } =
    context;
  if (action.score?.kind === 'touchdown') {
    if (facing(action.score.teamId, spotYardsToGoal) > 0)
      throw new RangeError('Touchdown movement must reach the opposing goal line');
    return touchdownResult(endState, action.score.teamId);
  }
  if (action.score?.kind === 'fieldGoal') {
    // 11-4-6: the Team scored upon receives the next free kick.
    const scored = { ...addPoints(endState, possessionTeamId, 3), down: null, yardsToDown: null };
    const nextPlaySetups = freeKickSetups(scored, possessionTeamId);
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
      if (startingPlayType === 'kickoff')
        return award(possessionTeamId, yardsToGoal === 50 || action.kick?.firstTouch === 'landingZone' ? 80 : 65);
      // 11-6: a punt touchback awards the receiving Team its 20.
      return award(opposingTeamId, 80);
    case 'fieldGoalMissed':
      // 11-4-2: the receivers take the ball at the spot of the kick, or at their 20 when the kick was inside it.
      return award(opposingTeamId, Math.min(80, 100 - fieldGoalKickSpot(yardsToGoal)));
    case 'continues':
      throw new RangeError('A Rulebook action cannot end inside a return');
    default:
      return award(action.endingPossessionTeamId, facing(action.endingPossessionTeamId, spotYardsToGoal));
  }
}
