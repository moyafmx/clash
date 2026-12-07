import { KNEEL_SECONDS } from '../action-generator.ts';
import type { Random } from '../random.ts';
import { hasTwoMinuteWarning, reachesTwoMinuteWarning, TWO_MINUTE_WARNING_SECONDS } from '../rulebook/clock.ts';
import type { GameRecorder } from './recorder.ts';

export type ClockBetweenPlays = 'stopWhenOutbounds' | 'nfl';

/** Whether the `stopWhenOutbounds` Clock stops between Plays: after a Play that ended out of bounds. */
function stopsOutOfBounds(recorder: GameRecorder, clock: ClockBetweenPlays): boolean {
  return clock === 'stopWhenOutbounds' && recorder.events.at(-1)?.eventName === 'playerOutbounds';
}

/**
 * Whether the Clock runs on to the next snap. With `stopWhenOutbounds`, it stops after an out-of-bounds ending; the
 * two modes differ only there.
 */
export function runsBetweenPlays(recorder: GameRecorder, clock: ClockBetweenPlays): boolean {
  return recorder.next.clockRunStopStatus === 'running' && !stopsOutOfBounds(recorder, clock);
}

/**
 * The hurry-up, inside 2:00: near the end of a half when in the opponent's half of the field, or in Q4 when
 * trailing or tied.
 */
function hurryUp(recorder: GameRecorder): boolean {
  const { next } = recorder;
  if (next.clockSecondsRemaining > TWO_MINUTE_WARNING_SECONDS) return false;
  const home = next.possessionTeamId === next.homeTeamId;
  const lead = home ? next.homeScore - next.awayScore : next.awayScore - next.homeScore;
  return (hasTwoMinuteWarning(next.period) && next.yardsToGoal <= 50) || (next.period === 'Q4' && lead <= 0);
}

/**
 * Runs the Clock between Plays. A running Clock loses 37 to 62 seconds, the normal pace, or 5 to 13 seconds in a
 * hurry-up, cut to 0 to 4 when that would run out the Period, which leaves time for a field goal. After a kneel it
 * loses `KNEEL_SECONDS.untilSnap` in either mode, never a hurry-up: the kneeling Team runs the play clock down. With
 * `stopWhenOutbounds`, it loses nothing after an out-of-bounds ending. Reaching 2:00 in Q2, Q4, or OT stops at the
 * Two-Minute Warning instead, and running out ends the Period.
 */
export function runBetweenPlays(recorder: GameRecorder, random: Random, clock: ClockBetweenPlays): void {
  const { next } = recorder;
  const remaining = next.clockSecondsRemaining;
  if (next.clockRunStopStatus !== 'running' || remaining === 0) return;
  if (stopsOutOfBounds(recorder, clock)) return;
  let runoff = random.int(37, 62);
  if (recorder.events.at(-1)?.eventName === 'kneel') runoff = random.int(...KNEEL_SECONDS.untilSnap);
  else if (hurryUp(recorder)) {
    runoff = random.int(5, 13);
    if (runoff >= remaining) runoff = random.int(0, 4);
  }
  if (reachesTwoMinuteWarning(next.period, remaining, remaining - runoff)) recorder.warn();
  else if (runoff >= remaining) recorder.expirePeriod();
  else recorder.runClock(runoff);
}
