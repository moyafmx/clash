import { makeChance } from '../action-generator.ts';
import { profile, type Situation } from './situation.ts';

/** GameSim's make chance for the deciding Team's kicker from the current spot. */
export function fieldGoalChance(situation: Situation): number {
  return makeChance(profile(situation, situation.team).kicker, situation.state.yardsToGoal);
}
