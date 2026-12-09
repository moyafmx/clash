// The Action Generator: the Events and Clock time of one on-field action for a Play Call. It never adjudicates; the
// Rulebook does. Internals live in src/action-generator/: action (shared context, picks and Event log), rush, pass,
// kickoff, punt, field-goal, conversion, tackle, fumble, fouls, foul-table.

import type { ActionContext } from './action-generator/action.ts';
import type { PlayerId, TeamId } from './football-entities.ts';
import { type PlayersOnField, teamRatings } from './personnel.ts';
import type { Random } from './random.ts';
import { opposingTeamOf } from './rulebook/shared.ts';
import type { GameStateValues } from './rulebook/types.ts';

export type { ActionContext, GeneratedAction, Side } from './action-generator/action.ts';
export { generateTwoPointConversion } from './action-generator/conversion.ts';
export { generateExtraPoint, generateFieldGoal, makeChance } from './action-generator/field-goal.ts';
export { FOULS, type FoulEntry, type FoulPhase } from './action-generator/foul-table.ts';
export {
  type ActionEnd,
  beforeSnapOptions,
  doubleFoulActions,
  drawFouls,
  duringPlayOptions,
  type Foul,
  type FoulOptions,
  RETURN_PHASES,
} from './action-generator/fouls.ts';
export { type DrawnInjury, drawInjury, INJURY_RATE, withInjury } from './action-generator/injury.ts';
export { generateKickoff, generateOnsideKick } from './action-generator/kickoff.ts';
export { generatePass } from './action-generator/pass.ts';
export { generatePunt } from './action-generator/punt.ts';
export { generateKneel, generateRush, KNEEL_SECONDS } from './action-generator/rush.ts';

/**
 * The context for one action. `offense` is the Team whose Players on Field are `onField.offense`: the Team with
 * possession on scrimmage Plays and conversions, the kicking Team on free kicks.
 */
export function actionContext(input: {
  state: GameStateValues;
  onField: PlayersOnField;
  random: Random;
  energy: (playerId: PlayerId) => number;
  offense: TeamId;
}): ActionContext {
  const { state, onField, offense } = input;
  return {
    random: input.random,
    energy: input.energy,
    offense: { team: offense, lineup: onField.offense },
    defense: { team: opposingTeamOf(state, offense), lineup: onField.defense },
    onFieldRatings: teamRatings(onField),
  };
}
