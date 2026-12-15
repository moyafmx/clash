// The Play Sheet: selects each Play Call, its starting Play Type, Formations, and Players on Field, then has the
// Action Generator produce the action. Internals live in src/play-sheet/:
// situation, play-type, onside, conversion-chart, penalty-choice, timeout.

import {
  type ActionContext,
  actionContext,
  type DrawnInjury,
  type FoulPhase,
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
  withInjury,
} from './action-generator.ts';
import type { Play, TeamId } from './football-entities.ts';
import type { FieldPersonnel, FormationKind, PlayersOnField, TeamRatings } from './personnel.ts';
import { goForTwo } from './play-sheet/conversion-chart.ts';
import { onsideChance } from './play-sheet/onside.ts';
import { foulBeforeSnap, withFoulDuringPlay } from './play-sheet/penalty-choice.ts';
import { type ScrimmageChoice, scrimmageChoice } from './play-sheet/play-type.ts';
import { type PlaySheetTeam, situation } from './play-sheet/situation.ts';
import type { Random } from './random.ts';
import { opposingTeamOf } from './rulebook/shared.ts';
import type { GameStateValues, RulebookInput, RulebookResult } from './rulebook/types.ts';

export { timeoutCaller } from './play-sheet/timeout.ts';

export type Choice = ScrimmageChoice | 'kickoff' | 'onsideKick' | 'extraPoint' | 'twoPointConversion';

interface PlayCall extends GeneratedAction {
  choice: Choice;
  startingPlayType: RulebookInput['startingPlayType'];
  onField: PlayersOnField;
  injury?: DrawnInjury;
}

interface Call {
  starting: RulebookInput['startingPlayType'];
  formation: FormationKind;
  generate: (context: ActionContext, state: GameStateValues) => GeneratedAction;
  foulsBeforeSnap: boolean;
  /** The phases of the generated action in which a foul can happen, in order. */
  foulPhases: (action: GeneratedAction) => readonly FoulPhase[];
  /** False for a kneel, the one snapped action with no injury draw. */
  injuries?: false;
}

const happened = (action: GeneratedAction, eventName: string) =>
  action.events.some(event => event.eventName === eventName);

const NO_FOULS = { foulsBeforeSnap: false, foulPhases: () => [] };

export const CALLS: Record<Choice, Call> = {
  kickoff: {
    starting: 'kickoff',
    formation: 'kickoff',
    generate: generateKickoff,
    foulsBeforeSnap: false,
    foulPhases: action => (happened(action, 'kickoffReturn') ? ['kickoffReturn'] : []),
  },
  onsideKick: { starting: 'onsideKick', formation: 'kickoff', generate: generateOnsideKick, ...NO_FOULS },
  // No fouls on a conversion: after a Clock Play, Game validation lets only the conversion itself follow, not a
  // Penalty Play that replays it.
  extraPoint: { starting: 'extraPoint', formation: 'fieldGoal', generate: generateExtraPoint, ...NO_FOULS },
  twoPointConversion: {
    starting: 'twoPointConversion',
    formation: 'normal',
    generate: generateTwoPointConversion,
    ...NO_FOULS,
  },
  kneel: { starting: 'rush', formation: 'normal', generate: generateKneel, ...NO_FOULS, injuries: false },
  run: {
    starting: 'rush',
    formation: 'normal',
    generate: generateRush,
    foulsBeforeSnap: true,
    foulPhases: () => ['run'],
  },
  pass: {
    starting: 'pass',
    formation: 'normal',
    generate: generatePass,
    foulsBeforeSnap: true,
    foulPhases: action => (happened(action, 'run') ? ['run'] : ['pass']),
  },
  punt: {
    starting: 'punt',
    formation: 'punt',
    generate: generatePunt,
    foulsBeforeSnap: true,
    // A flag and its outcome cannot span a Punt and a continuation Fumble Play.
    foulPhases: action =>
      happened(action, 'fumbleLost') ? [] : happened(action, 'puntReturn') ? ['punt', 'puntReturn'] : ['punt'],
  },
  fieldGoal: {
    starting: 'fieldGoal',
    formation: 'fieldGoal',
    generate: generateFieldGoal,
    foulsBeforeSnap: true,
    foulPhases: () => ['fieldGoal'],
  },
};

/** On a Kickoff the receiving Team has possession, so the kicking Team is the other one. */
const kickingTeam = (state: GameStateValues) => opposingTeamOf(state, state.possessionTeamId);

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
    const kicking = allowed.has('kickoff') ? kickingTeam(state) : state.possessionTeamId;
    const onside = allowed.has('onsideKick') && random.next() < onsideChance(seen(state, kicking));
    return onside || !allowed.has('kickoff') ? 'onsideKick' : 'kickoff';
  }
  if (allowed.has('extraPoint') || allowed.has('twoPointConversion')) {
    const state = startingState(allowed.has('extraPoint') ? 'extraPoint' : 'twoPointConversion');
    const two = allowed.has('twoPointConversion') && goForTwo(seen(state, state.possessionTeamId));
    return two || !allowed.has('extraPoint') ? 'twoPointConversion' : 'extraPoint';
  }
  const state = startingState(allowed.has('rush') ? 'rush' : 'pass');
  return scrimmageChoice(seen(state, state.possessionTeamId), choice => allowed.has(CALLS[choice].starting));
}

/**
 * Fills the Formation for a choice, draws any foul, and generates its action. A Play stopped by a foul before the
 * snap draws no injury; any other Play but a kneel draws one after its fouls.
 */
export function callPlay(input: {
  choice: Choice;
  capBlockedKickProbability?: boolean;
  startingState: (playType: Play['playType']) => GameStateValues;
  personnel: FieldPersonnel;
  random: Random;
  /** The Rulebook's result for an action of this starting Play Type, without recording it. */
  preview: (startingPlayType: RulebookInput['startingPlayType'], action: GeneratedAction) => RulebookResult | Error;
}): PlayCall {
  const { choice, personnel, random } = input;
  const { starting, formation, generate, foulsBeforeSnap, foulPhases, injuries = true } = CALLS[choice];
  const state = input.startingState(starting);
  const offense = choice === 'kickoff' ? kickingTeam(state) : state.possessionTeamId;
  const defense = opposingTeamOf(state, offense);
  const onField = personnel.fill(formation, offense, defense, random);
  const context = actionContext({ state, onField, random, energy: id => personnel.energy(id), offense });
  const call = { choice, startingPlayType: starting, onField };
  const sides = { offense: context.offense, defense: context.defense };
  context.capBlockedKickProbability = input.capBlockedKickProbability;
  const beforeSnap = foulsBeforeSnap ? foulBeforeSnap({ state, ...sides, random }) : undefined;
  if (beforeSnap) return { ...call, ...beforeSnap.accepted };
  const action = generate(context, state);
  const preview = (generated: GeneratedAction) => input.preview(starting, generated);
  const phases = foulPhases(action);
  const played = withFoulDuringPlay({ phases, action, state, ...sides, preview, random });
  return { ...call, ...(injuries ? withInjury(played, onField, random) : played) };
}

/**
 * Each Team's pre-game Team Ratings, starting quarterback, and kicker, from the top of its Depth Chart, computed once so
 * Play Type selection can tilt pass versus run and judge field goals.
 */
export function playSheetTeams(
  personnel: FieldPersonnel,
  ratings: ReadonlyMap<TeamId, TeamRatings>,
): ReadonlyMap<TeamId, PlaySheetTeam> {
  return new Map(
    [...ratings].map(([team, teamRatings]) => {
      return [
        team,
        { ratings: teamRatings, quarterback: personnel.lead(team, 'QB'), kicker: personnel.lead(team, 'K') },
      ];
    }),
  );
}
