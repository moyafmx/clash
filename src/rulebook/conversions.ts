import { interpretConversion } from '../event-interpretation.ts';
import { parsePlay } from '../football-entities.ts';
import {
  addPoints,
  conversionDrivePlay,
  freeKickSetups,
  isPlayingSpot,
  offering,
  opposingTeamOf,
  recordSinglePossessionAction,
  stateValues,
} from './shared.ts';
import type { ConversionInput, RulebookResult } from './types.ts';

/** NFLRB 11-3: a Conversion is untimed and scores one (kick) or two (run or pass); then the scoring Team kicks (6-1-1, 6-1-6). */
export function adjudicateConversion(input: ConversionInput): RulebookResult {
  const { initialState, elapsedClockSeconds, driveContext, startingPlayType } = input;
  const { possessionTeamId, yardsToGoal, clockSecondsRemaining, clockRunStopStatus } = initialState;
  if (!isPlayingSpot(initialState) || initialState.down !== null || initialState.yardsToDown !== null)
    throw new RangeError('Invalid Initial Game State for an extra point or two-point conversion');
  if (
    !Number.isInteger(clockSecondsRemaining) ||
    clockSecondsRemaining < 0 ||
    clockRunStopStatus !== (clockSecondsRemaining === 0 ? 'expired' : 'stopped')
  )
    throw new RangeError('A Conversion starts with a stopped Clock, or an expired Clock at zero');
  if (elapsedClockSeconds !== 0) throw new RangeError('A Conversion is untimed and consumes no Game Clock time');

  const { events, identity } = recordSinglePossessionAction(input);
  const opposingTeamId = opposingTeamOf(initialState, possessionTeamId);
  const attempt = interpretConversion({
    events,
    conversionType: startingPlayType,
    possessionTeamId,
    opposingTeamId,
    initialYardsToGoal: yardsToGoal,
  });
  const play = parsePlay({
    ...identity,
    ...conversionDrivePlay(driveContext, possessionTeamId),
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
