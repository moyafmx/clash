// A stand-in Play Sheet that keeps whole Games running until P7 ports GameSim's decisions. Every action it selects
// comes from the Action Generator. It never kicks onside or calls a timeout.
import {
  actionContext,
  type GeneratedAction,
  generateExtraPoint,
  generateFieldGoal,
  generateKickoff,
  generatePass,
  generatePunt,
  generateRush,
  generateTwoPointConversion,
} from '../action-generator.ts';
import type { Play } from '../football-entities.ts';
import type { FieldPersonnel, FormationKind, PlayersOnField } from '../personnel.ts';
import type { Random } from '../random.ts';
import type { GameStateValues, RulebookInput } from '../rulebook/types.ts';

/** Pass attempts and sacks over scrimmage Plays in the legacy Season: 18,742 of 33,377. */
const PASS_SHARE = 0.56;
/** Two Point Conversions over conversions in the legacy Season: 138 of 1,370. */
const TWO_POINT_SHARE = 0.1;
/** Attempt field goals up to this many yards to the goal line, a kick of about 55 yards. */
const FIELD_GOAL_RANGE = 38;

export interface PlannedAction extends GeneratedAction {
  startingPlayType: RulebookInput['startingPlayType'];
  onField: PlayersOnField;
}

type Generator = (context: ReturnType<typeof actionContext>, state: GameStateValues) => GeneratedAction;

export function placeholderAction(input: {
  allowedPlayTypes: ReadonlySet<Play['playType']>;
  startingState: (playType: Play['playType']) => GameStateValues;
  personnel: FieldPersonnel;
  random: Random;
}): PlannedAction {
  const { allowedPlayTypes, startingState, personnel, random } = input;
  const run = (
    startingPlayType: PlannedAction['startingPlayType'],
    formation: FormationKind,
    generate: Generator,
    options: { kicking?: boolean } = {},
  ): PlannedAction => {
    const state = startingState(startingPlayType);
    const other = state.possessionTeamId === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
    // On a free kick the receiving Team has possession; the kicking Team lines up as the offense.
    const [offense, defense] = options.kicking ? [other, state.possessionTeamId] : [state.possessionTeamId, other];
    const onField = personnel.fill(formation, offense, defense, random);
    const context = actionContext({ state, onField, random, energy: id => personnel.energy(id), offense });
    return { startingPlayType, onField, ...generate(context, state) };
  };

  if (allowedPlayTypes.has('kickoff')) return run('kickoff', 'kickoff', generateKickoff, { kicking: true });
  if (allowedPlayTypes.has('extraPoint'))
    return allowedPlayTypes.has('twoPointConversion') && random.next() < TWO_POINT_SHARE
      ? run('twoPointConversion', 'normal', generateTwoPointConversion)
      : run('extraPoint', 'fieldGoal', generateExtraPoint);
  if (allowedPlayTypes.has('twoPointConversion'))
    return run('twoPointConversion', 'normal', generateTwoPointConversion);
  if (!allowedPlayTypes.has('rush'))
    throw new RangeError(`The placeholder cannot choose from ${[...allowedPlayTypes]}`);
  const state = startingState('rush');
  if (state.down === 4 && !(state.yardsToDown !== null && state.yardsToDown <= 1 && state.yardsToGoal <= 50)) {
    if (state.yardsToGoal <= FIELD_GOAL_RANGE && allowedPlayTypes.has('fieldGoal'))
      return run('fieldGoal', 'fieldGoal', generateFieldGoal);
    if (allowedPlayTypes.has('punt')) return run('punt', 'punt', generatePunt);
  }
  return allowedPlayTypes.has('pass') && random.next() < PASS_SHARE
    ? run('pass', 'normal', generatePass)
    : run('rush', 'normal', generateRush);
}
