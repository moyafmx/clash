import { interpretAction } from '../event-interpretation.ts';
import { type Play, parsePlay, type TeamId } from '../football-entities.ts';
import { hasTwoMinuteWarning, TWO_MINUTE_WARNING_SECONDS } from './clock.ts';
import {
  assignGroups,
  awardSeries,
  isPlayingSpot,
  isTimedDuration,
  nextDrivePlay,
  offering,
  opposingTeamOf,
  recordSinglePossessionAction,
  scoreScrimmage,
  scrimmagePlayTypes,
  stateValues,
  touchdownResult,
} from './shared.ts';
import type { GameStateValues, RulebookResult, ScrimmageInput } from './types.ts';

/**
 * NFLRB 7-2, 7-3, 8-7 and 11-2: field position follows effective movement across every change of possession.
 * A failed fourth down awards the opponent the dead-ball spot (3-2-3(d)); any change of possession stops the Clock (4-4(i)).
 */
export function adjudicateScrimmage(input: ScrimmageInput): RulebookResult {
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
  const opposingTeamId = opposingTeamOf(initialState, possessionTeamId);
  const action = interpretAction({
    events,
    entry: 'snap',
    startingPlayType: input.startingPlayType,
    possessionTeamId,
    opposingTeamId,
    initialYardsToGoal: yardsToGoal,
  });
  const endClockSeconds = clockSecondsRemaining - elapsedClockSeconds;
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
  const lateLimit =
    initialState.period === 'Q2' ? TWO_MINUTE_WARNING_SECONDS : hasTwoMinuteWarning(initialState.period) ? 300 : -1;
  const outOfBoundsInLateWindow = endClockSeconds <= lateLimit && elapsedClockSeconds <= 10;
  const staysRunning =
    action.possessionChanges === 0 &&
    !turnoverOnDowns &&
    (action.ending === 'tackleInbounds' ||
      action.ending === 'kneel' ||
      action.ending === 'recoveryTackle' ||
      (action.ending === 'playerOutbounds' && !outOfBoundsInLateWindow));
  const clockAfter = endClockSeconds === 0 ? 'expired' : staysRunning ? 'running' : 'stopped';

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
    clockSecondsRemaining: endClockSeconds,
    clockRunStopStatus: clockAfter,
  };

  if (action.score?.kind === 'touchdown') {
    if (facing(action.score.teamId, stopYardsToGoal) > 0)
      throw new RangeError('Touchdown movement must reach the opposing goal line');
    const earned = action.possessionChanges === 0 && action.score.teamId === possessionTeamId;
    return { ...result, ...touchdownResult(endState, action.score.teamId), ...(earned && { firstDown: true }) };
  }

  if (action.score?.kind === 'safety') {
    if (stopYardsToGoal < 100) throw new RangeError('Safety movement must reach the Possession Team’s goal line');
    const scored = { ...scoreScrimmage(endState, opposingTeamId, 2), yardsToGoal: 100 };
    // NFLRB 6-1-1: the scored-upon Team free-kicks from its 20. Kickoff Yards To Goal is the receiving Team's view.
    const nextPlaySetups = new Map<Play['playType'], GameStateValues>([
      [
        'kickoff',
        {
          ...scored,
          possessionTeamId: opposingTeamId,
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
        ? awardSeries(endState, opposingTeamId, 100 - spot)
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
    ...(newSeries && { firstDown: true }),
  };
}
