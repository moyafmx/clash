// The Play Sheet: selects each Play Call, its starting Play Type, Formations, and Players on Field, then has the
// Action Generator produce the action. Ported from GameSim's getPlayType. Internals live in src/play-sheet/:
// situation, play-type, field-goal, onside, conversion-chart, timeout.
import {
  actionContext,
  type GeneratedAction,
  generateExtraPoint,
  generateFieldGoal,
  generateKickoff,
  generateKneel,
  generateOnsideKick,
  generatePass,
  generatePunt,
  generateRush,
  generateTwoPointConversion,
} from './action-generator.ts';
import type { Play, TeamId } from './football-entities.ts';
import type { FieldPersonnel, FormationKind, PlayersOnField, TeamRatings } from './personnel.ts';
import { goForTwo } from './play-sheet/conversion-chart.ts';
import { onsideChance } from './play-sheet/onside.ts';
import { foulBeforeSnap, withFoulDuringPlay } from './play-sheet/penalty-choice.ts';
import { type ScrimmageChoice, scrimmageChoice } from './play-sheet/play-type.ts';
import { type PlaySheetTeam, situation } from './play-sheet/situation.ts';
import type { Random } from './random.ts';
import type { GameStateValues, RulebookInput, RulebookResult } from './rulebook/types.ts';

export type { PlaySheetTeam } from './play-sheet/situation.ts';
export { timeoutCaller } from './play-sheet/timeout.ts';

export type Choice = ScrimmageChoice | 'kickoff' | 'onsideKick' | 'extraPoint' | 'twoPointConversion';

export interface PlayCall extends GeneratedAction {
  choice: Choice;
  startingPlayType: RulebookInput['startingPlayType'];
  onField: PlayersOnField;
}

type Generator = (context: ReturnType<typeof actionContext>, state: GameStateValues) => GeneratedAction;

const CALLS: Record<
  Choice,
  { starting: RulebookInput['startingPlayType']; formation: FormationKind; generate: Generator }
> = {
  kickoff: { starting: 'kickoff', formation: 'kickoff', generate: generateKickoff },
  onsideKick: { starting: 'onsideKick', formation: 'kickoff', generate: generateOnsideKick },
  extraPoint: { starting: 'extraPoint', formation: 'fieldGoal', generate: generateExtraPoint },
  twoPointConversion: { starting: 'twoPointConversion', formation: 'normal', generate: generateTwoPointConversion },
  kneel: { starting: 'rush', formation: 'normal', generate: generateKneel },
  run: { starting: 'rush', formation: 'normal', generate: generateRush },
  pass: { starting: 'pass', formation: 'normal', generate: generatePass },
  punt: { starting: 'punt', formation: 'punt', generate: generatePunt },
  fieldGoal: { starting: 'fieldGoal', formation: 'fieldGoal', generate: generateFieldGoal },
};

/** The choice for the next Play, always one the Rulebook allows. */
export function chooseNextPlay(input: {
  allowedPlayTypes: ReadonlySet<Play['playType']>;
  startingState: (playType: Play['playType']) => GameStateValues;
  teams: ReadonlyMap<TeamId, PlaySheetTeam>;
  firstOvertimePossession: boolean;
  random: Random;
}): Choice {
  const { allowedPlayTypes: allowed, startingState, random } = input;
  const seen = (state: GameStateValues, team: TeamId) => situation({ ...input, state, team });
  if (allowed.has('kickoff') || allowed.has('onsideKick')) {
    const state = startingState(allowed.has('kickoff') ? 'kickoff' : 'onsideKick');
    // A Kickoff state gives the receiving Team possession; the kicking Team decides.
    const kicking = allowed.has('kickoff')
      ? state.possessionTeamId === state.homeTeamId
        ? state.awayTeamId
        : state.homeTeamId
      : state.possessionTeamId;
    const onside = allowed.has('onsideKick') && random.next() < onsideChance(seen(state, kicking));
    return onside || !allowed.has('kickoff') ? 'onsideKick' : 'kickoff';
  }
  if (allowed.has('extraPoint') || allowed.has('twoPointConversion')) {
    const state = startingState(allowed.has('extraPoint') ? 'extraPoint' : 'twoPointConversion');
    const two = allowed.has('twoPointConversion') && goForTwo(seen(state, state.possessionTeamId));
    return two || !allowed.has('extraPoint') ? 'twoPointConversion' : 'extraPoint';
  }
  const state = startingState(allowed.has('rush') ? 'rush' : 'pass');
  return scrimmageChoice(seen(state, state.possessionTeamId), allowed);
}

/** Fills the Formation for a choice, draws any foul, and generates its action. */
export function callPlay(input: {
  choice: Choice;
  startingState: (playType: Play['playType']) => GameStateValues;
  personnel: FieldPersonnel;
  random: Random;
  /** The Rulebook's result for an action of this starting Play Type, without recording it. */
  preview: (startingPlayType: RulebookInput['startingPlayType'], action: GeneratedAction) => RulebookResult | Error;
}): PlayCall {
  const { choice, personnel, random } = input;
  const { starting, formation, generate } = CALLS[choice];
  const state = input.startingState(starting);
  const other = state.possessionTeamId === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
  // On a Kickoff the receiving Team has possession; the kicking Team lines up as the offense.
  const [offense, defense] = choice === 'kickoff' ? [other, state.possessionTeamId] : [state.possessionTeamId, other];
  const onField = personnel.fill(formation, offense, defense, random);
  const context = actionContext({ state, onField, random, energy: id => personnel.energy(id), offense });
  const call = { choice, startingPlayType: starting, onField };
  const sides = { offense: context.offense, defense: context.defense };
  const beforeSnap = foulBeforeSnap({ choice, state, ...sides, random });
  if (beforeSnap) return { ...call, ...beforeSnap.accepted };
  const action = generate(context, state);
  const preview = (generated: GeneratedAction) => input.preview(starting, generated);
  return { ...call, ...withFoulDuringPlay({ choice, action, state, ...sides, preview, random }) };
}

/** D1: each Team's pre-game Team Ratings, starting quarterback, and kicker, from the top of its Depth Chart. */
export function playSheetTeams(
  personnel: FieldPersonnel,
  ratings: ReadonlyMap<TeamId, TeamRatings>,
): ReadonlyMap<TeamId, PlaySheetTeam> {
  return new Map(
    [...ratings].map(([team, teamRatings]) => {
      const first = (position: 'QB' | 'K') => {
        const rated = personnel.depthCharts.get(team)?.get(position)?.[0];
        if (!rated) throw new RangeError(`${team} has no ${position}`);
        return rated;
      };
      return [team, { ratings: teamRatings, quarterback: first('QB'), kicker: first('K') }];
    }),
  );
}
