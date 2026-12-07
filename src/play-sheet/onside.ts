// When to kick onside, ported from GameSim's probOnside. The deciding Team is the kicking Team.
import { REGULATION_QUARTERS, type Situation } from './situation.ts';

export function onsideChance(situation: Situation): number {
  const { quarter, pointsDown, state } = situation;
  // A free kick after a safety comes from the 20.
  if (state.yardsToGoal < 35) return 0;
  // A rare surprise before the 4th quarter; never in overtime.
  if (quarter < REGULATION_QUARTERS) return 0.001;
  if (quarter !== REGULATION_QUARTERS) return 0;
  const scoresDown = Math.ceil(pointsDown / 8);
  if (scoresDown <= 0 || scoresDown >= 4) return 0;
  const seconds = state.clockSecondsRemaining;
  if (seconds < 120) return 1;
  if (scoresDown >= 2 && seconds < 150) return 0.9;
  if (scoresDown >= 3 && seconds < 210) return 0.8;
  if (scoresDown >= 2 && seconds < 300) return scoresDown / 20;
  return 0;
}
