// What the Play Sheet sees before a Play: the Game State as the Rulebook gives it, and both Teams' pre-game Team
// Ratings, starting quarterback, and kicker. The deciding Team need not be the Team in possession: on a free kick the
// state is the Kickoff state, where possession and yardsToGoal belong to the receiving Team and the kicking Team
// decides, and onside.ts reads yardsToGoal that way.
import type { TeamId } from '../football-entities.ts';
import type { RatedPlayer, TeamRatings } from '../personnel.ts';
import type { Random } from '../random.ts';
import { opposingTeamOf } from '../rulebook/shared.ts';
import type { GameStateValues } from '../rulebook/types.ts';

export interface PlaySheetTeam {
  ratings: TeamRatings;
  quarterback: RatedPlayer;
  kicker: RatedPlayer;
}

export interface Situation {
  random: Random;
  state: GameStateValues;
  /** The deciding Team: possession on scrimmage Plays and conversions, the kicking Team on free kicks. */
  team: TeamId;
  opponent: TeamId;
  teams: ReadonlyMap<TeamId, PlaySheetTeam>;
  /** The opponent's score minus the deciding Team's. */
  pointsDown: number;
  /** 1 to 4, or 5 in overtime, as GameSim counts quarters. */
  quarter: number;
  /** In overtime, whether the first Team to possess still has the ball. */
  firstOvertimePossession: boolean;
}

export const REGULATION_QUARTERS = 4;

export function situation(input: {
  random: Random;
  state: GameStateValues;
  team: TeamId;
  teams: ReadonlyMap<TeamId, PlaySheetTeam>;
  firstOvertimePossession: boolean;
}): Situation {
  const { state, team } = input;
  const home = team === state.homeTeamId;
  return {
    ...input,
    opponent: opposingTeamOf(state, team),
    pointsDown: home ? state.awayScore - state.homeScore : state.homeScore - state.awayScore,
    quarter: state.period === 'OT' ? 5 : Number(state.period.slice(1)),
  };
}

export function profile(situation: Situation, team: TeamId): PlaySheetTeam {
  const found = situation.teams.get(team);
  if (!found) throw new RangeError(`No Play Sheet profile for ${team}`);
  return found;
}

/** GameSim's Periods that end with the next half or the Game: Q2, Q4, and overtime. */
export const periodEndsHalf = (quarter: number) => quarter === 2 || quarter >= REGULATION_QUARTERS;
