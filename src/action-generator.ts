// The Action Generator: the Events and Clock time of one on-field action for a Play Call. It never adjudicates; the
// Rulebook does. Internals live in src/action-generator/: ball, rush, pass, tackle, fumble.

import type { ActionContext } from './action-generator/ball.ts';
import type { PlayerId } from './football-entities.ts';
import { type PlayersOnField, teamRatings } from './personnel.ts';
import type { Random } from './random.ts';
import type { GameStateValues } from './rulebook/types.ts';

export type { ActionContext, GeneratedAction, Side } from './action-generator/ball.ts';
export { generatePass } from './action-generator/pass.ts';
export { generateKneel, generateRush } from './action-generator/rush.ts';

/** The context for one action by the Team with possession in `state`, with these Players on Field. */
export function actionContext(input: {
  state: GameStateValues;
  onField: PlayersOnField;
  random: Random;
  energy: (playerId: PlayerId) => number;
}): ActionContext {
  const { state, onField } = input;
  const defense = state.possessionTeamId === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
  return {
    random: input.random,
    energy: input.energy,
    offense: { team: state.possessionTeamId, lineup: onField.offense },
    defense: { team: defense, lineup: onField.defense },
    ratings: teamRatings(onField),
  };
}
