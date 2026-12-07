import type { Random } from '../random.ts';
import type { RulebookResult } from '../rulebook/types.ts';
import type { GameRecorder } from './recorder.ts';

const WARNING_SECONDS = 120;

export type ClockBetweenPlays = 'gameSim' | 'nfl';

/** The ending after which GameSim stops the Clock between Plays, if the last Play had one. */
function gameSimStop(recorder: GameRecorder, clock: ClockBetweenPlays): 'playerOutbounds' | 'kneel' | undefined {
  if (clock !== 'gameSim') return undefined;
  const last = recorder.events.at(-1)?.eventName;
  if (last === 'playerOutbounds') return 'playerOutbounds';
  return last === 'kneel' ? 'kneel' : undefined;
}
const HALF_ENDS = new Set(['Q2', 'Q4', 'OT']);

/**
 * Whether the Clock runs on to the next snap. With `gameSim`, it stops after an out-of-bounds ending, and after a
 * kneel, whose time GameSim charges as part of the kneel.
 */
export function runsBetweenPlays(recorder: GameRecorder, clock: ClockBetweenPlays): boolean {
  return recorder.next.clockRunStopStatus === 'running' && !gameSimStop(recorder, clock);
}

/**
 * GameSim's hurry-up, inside 2:00: near the end of a half when in the opponent's half of the field, or in Q4 when
 * trailing or tied.
 */
function hurryUp(recorder: GameRecorder): boolean {
  const { next } = recorder;
  if (next.clockSecondsRemaining > WARNING_SECONDS) return false;
  const home = next.possessionTeamId === next.homeTeamId;
  const lead = home ? next.homeScore - next.awayScore : next.awayScore - next.homeScore;
  return (HALF_ENDS.has(next.period) && next.yardsToGoal <= 50) || (next.period === 'Q4' && lead <= 0);
}

/**
 * Runs the Clock between Plays. A running Clock loses 37 to 62 seconds, the normal pace, or 5 to 13 seconds in a
 * hurry-up, cut to 0 to 4 when that would run out the Period, which leaves time for a field goal. With `gameSim`, it
 * loses nothing after an out-of-bounds ending and 39 to 40 seconds after a kneel. Reaching 2:00 in Q2, Q4, or OT stops at the Two-Minute Warning
 * instead, and running out ends the Period. Returns the Rulebook result when a Clock Play was recorded.
 */
export function runBetweenPlays(
  recorder: GameRecorder,
  random: Random,
  clock: ClockBetweenPlays,
): RulebookResult | undefined {
  const { next } = recorder;
  const remaining = next.clockSecondsRemaining;
  if (next.clockRunStopStatus !== 'running' || remaining === 0) return undefined;
  const stop = gameSimStop(recorder, clock);
  if (stop === 'playerOutbounds') return undefined;
  let runoff = random.int(37, 62);
  if (stop === 'kneel') runoff = random.int(39, 40);
  else if (hurryUp(recorder)) {
    runoff = random.int(5, 13);
    if (runoff >= remaining) runoff = random.int(0, 4);
  }
  const warningPeriod = HALF_ENDS.has(next.period);
  if (warningPeriod && remaining >= WARNING_SECONDS && remaining - runoff <= WARNING_SECONDS) return recorder.warn();
  if (runoff >= remaining) return recorder.expirePeriod();
  recorder.next = { ...next, clockSecondsRemaining: remaining - runoff };
  return undefined;
}
