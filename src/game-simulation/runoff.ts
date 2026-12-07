import type { Random } from '../random.ts';
import type { RulebookResult } from '../rulebook/types.ts';
import type { GameRecorder } from './recorder.ts';

const WARNING_SECONDS = 120;

/**
 * Runs the Clock between Plays. A running Clock loses 37 to 62 seconds, the normal pace between Plays. Reaching 2:00 in
 * Q2, Q4, or OT stops at the Two-Minute Warning instead, and running out ends the Period. Returns the Rulebook result
 * when a Clock Play was recorded.
 */
export function runBetweenPlays(recorder: GameRecorder, random: Random): RulebookResult | undefined {
  const { next } = recorder;
  const remaining = next.clockSecondsRemaining;
  if (next.clockRunStopStatus !== 'running' || remaining === 0) return undefined;
  const runoff = random.int(37, 62);
  const warningPeriod = next.period === 'Q2' || next.period === 'Q4' || next.period === 'OT';
  if (warningPeriod && remaining >= WARNING_SECONDS && remaining - runoff <= WARNING_SECONDS) return recorder.warn();
  if (runoff >= remaining) return recorder.expirePeriod();
  recorder.next = { ...next, clockSecondsRemaining: remaining - runoff };
  return undefined;
}
