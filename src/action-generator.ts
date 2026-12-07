// The Action Generator: the Events and Clock time of one on-field action for a Play Call. It never adjudicates; the
// Rulebook does. Internals live in src/action-generator/: ball, rush, pass, kickoff, punt, field-goal, conversion,
// tackle, fumble.

import type { ActionContext } from './action-generator/ball.ts';
import type { PlayerId, TeamId } from './football-entities.ts';
import { type PlayersOnField, teamRatings } from './personnel.ts';
import type { Random } from './random.ts';
import type { GameStateValues } from './rulebook/types.ts';

export type { ActionContext, GeneratedAction, Side } from './action-generator/ball.ts';
export { generateTwoPointConversion } from './action-generator/conversion.ts';
export { generateExtraPoint, generateFieldGoal, makeChance } from './action-generator/field-goal.ts';
export { generateKickoff, generateOnsideKick } from './action-generator/kickoff.ts';
export { generatePass } from './action-generator/pass.ts';
export { generatePunt } from './action-generator/punt.ts';
export { generateKneel, generateRush } from './action-generator/rush.ts';

/**
 * The context for one action. `offense` is the Team whose Players on Field are `onField.offense`: the Team with
 * possession on scrimmage Plays and conversions, the kicking Team on free kicks.
 */
export function actionContext(input: {
  state: GameStateValues;
  onField: PlayersOnField;
  random: Random;
  energy: (playerId: PlayerId) => number;
  offense?: TeamId;
}): ActionContext {
  const { state, onField } = input;
  const offense = input.offense ?? state.possessionTeamId;
  const defense = offense === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
  return {
    random: input.random,
    energy: input.energy,
    offense: { team: offense, lineup: onField.offense },
    defense: { team: defense, lineup: onField.defense },
    ratings: teamRatings(onField),
  };
}
