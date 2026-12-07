// When a Team calls a timeout after a Play, ported from GameSim. Either Team may call one: the offense or the defense.
import type { TeamId } from '../football-entities.ts';
import type { Random } from '../random.ts';
import { opposingTeamOf } from '../rulebook/shared.ts';
import type { GameStateValues } from '../rulebook/types.ts';

const RANDOM_OFFENSE = 0.01;
const RANDOM_DEFENSE = 0.003;
const NO_POINT_LEAD = 24;
const DEFENSE_STOPS_UNDER = 150;
const OFFENSE_STOPS_UNDER = 90;

/**
 * The Team that calls a timeout after a Play, if any. `eligible` is the Rulebook's set of Teams that may call one. No
 * timeout follows a Play that reached the Two-Minute Warning.
 */
export function timeoutCaller(input: {
  state: GameStateValues;
  eligible: ReadonlySet<TeamId>;
  reachedWarning: boolean;
  /** Whether the Clock runs on to the next snap; GameSim stops it after a kneel or an out-of-bounds ending. */
  clockRuns: boolean;
  random: Random;
}): TeamId | undefined {
  const { state, eligible, reachedWarning, clockRuns, random } = input;
  if (reachedWarning || eligible.size === 0 || state.clockSecondsRemaining <= 0) return undefined;
  const offense = state.possessionTeamId;
  const defense = opposingTeamOf(state, offense);
  const pick = (team: TeamId) => (eligible.has(team) ? team : undefined);
  // A small chance at any time.
  if (random.next() < RANDOM_OFFENSE) return pick(offense);
  if (random.next() < RANDOM_DEFENSE) return pick(defense);
  // Late in a half, only to stop a running Clock.
  if (!clockRuns || state.period === 'Q1' || state.period === 'Q3') return undefined;
  const seconds = state.clockSecondsRemaining;
  if (state.period === 'Q2') return seconds < OFFENSE_STOPS_UNDER ? pick(offense) : undefined;
  const lead = offense === state.homeTeamId ? state.homeScore - state.awayScore : state.awayScore - state.homeScore;
  if (lead >= NO_POINT_LEAD) return undefined;
  if (lead > 0) return seconds < DEFENSE_STOPS_UNDER ? pick(defense) : undefined;
  return seconds < OFFENSE_STOPS_UNDER ? pick(offense) : undefined;
}
