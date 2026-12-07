import type { Random } from '../random.ts';
import { hasTwoMinuteWarning, reachesTwoMinuteWarning, TWO_MINUTE_WARNING_SECONDS } from '../rulebook/clock.ts';
import type { GameRecorder } from './recorder.ts';

export type ClockBetweenPlays = 'stopWhenOutbounds' | 'nfl';

/** The ending after which the `stopWhenOutbounds` Clock stops between Plays, if the last Play had one. */
function outboundsStop(recorder: GameRecorder, clock: ClockBetweenPlays): 'playerOutbounds' | 'kneel' | undefined {
  if (clock !== 'stopWhenOutbounds') return undefined;
  const last = recorder.events.at(-1)?.eventName;
  if (last === 'playerOutbounds') return 'playerOutbounds';
  return last === 'kneel' ? 'kneel' : undefined;
}

/**
 * Whether the Clock runs on to the next snap. With `stopWhenOutbounds`, it stops after an out-of-bounds ending, and after a
 * kneel, whose time is charged as part of the kneel.
 */
export function runsBetweenPlays(recorder: GameRecorder, clock: ClockBetweenPlays): boolean {
  return recorder.next.clockRunStopStatus === 'running' && !outboundsStop(recorder, clock);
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
 * hurry-up, cut to 0 to 4 when that would run out the Period, which leaves time for a field goal. With `stopWhenOutbounds`, it
 * loses nothing after an out-of-bounds ending and 39 to 40 seconds after a kneel. Reaching 2:00 in Q2, Q4, or OT stops at the Two-Minute Warning
 * instead, and running out ends the Period.
 */
export function runBetweenPlays(recorder: GameRecorder, random: Random, clock: ClockBetweenPlays): void {
  const { next } = recorder;
  const remaining = next.clockSecondsRemaining;
  if (next.clockRunStopStatus !== 'running' || remaining === 0) return;
  const stop = outboundsStop(recorder, clock);
  if (stop === 'playerOutbounds') return;
  let runoff = random.int(37, 62);
  if (stop === 'kneel') runoff = random.int(39, 40);
  else if (hurryUp(recorder)) {
    runoff = random.int(5, 13);
    if (runoff >= remaining) runoff = random.int(0, 4);
  }
  if (reachesTwoMinuteWarning(next.period, remaining, remaining - runoff)) recorder.warn();
  else if (runoff >= remaining) recorder.expirePeriod();
  else recorder.runClock(runoff);
}
