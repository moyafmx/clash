// Fouls on a called Play, and whether the offended Team accepts or declines, ported from GameSim. Each option is
// adjudicated by the Rulebook, which is pure, and the offended Team keeps the best result in GameSim's order.
import {
  type ActionEnd,
  beforeSnapOptions,
  doubleFoulActions,
  drawFouls,
  duringPlayOptions,
  type Foul,
  type FoulOptions,
  type FoulPhase,
} from '../action-generator/fouls.ts';
import type { GeneratedAction, Side } from '../action-generator.ts';
import type { TeamId } from '../football-entities.ts';
import type { Random } from '../random.ts';
import type { GameStateValues, RulebookResult } from '../rulebook/types.ts';

/** The Rulebook's result for an action, or the reason it rejects it. */
export type Preview = (action: GeneratedAction) => RulebookResult | Error;

const SNAPPED = new Set(['run', 'pass', 'punt', 'fieldGoal']);

/** A foul before the snap, drawn before the action is generated. */
export function foulBeforeSnap(input: {
  choice: string;
  state: GameStateValues;
  offense: Side;
  defense: Side;
  random: Random;
}): FoulOptions | undefined {
  if (!SNAPPED.has(input.choice)) return undefined;
  // A foul before the snap kills the Play, so one is drawn.
  const [foul] = drawFouls(input.random, 'beforeSnap', input.offense, input.defense, 1);
  return foul && beforeSnapOptions(foul, input.state);
}

/** The phases of a generated action in which a foul can happen, in GameSim's order. */
function phases(choice: string, action: GeneratedAction): FoulPhase[] {
  const names = new Set(action.events.map(event => event.eventName));
  if (choice === 'run' || (choice === 'pass' && names.has('run'))) return ['run'];
  if (choice === 'pass') return ['pass'];
  if (choice === 'punt') return names.has('puntReturn') ? ['punt', 'puntReturn'] : ['punt'];
  if (choice === 'kickoff') return names.has('kickoffReturn') ? ['kickoffReturn'] : [];
  // No fouls on a conversion: after a Clock Play, Game validation lets only the conversion itself follow, not a
  // Penalty Play that replays it.
  if (choice === 'fieldGoal') return ['fieldGoal'];
  return [];
}

/**
 * The action as recorded after any foul during it. `offense` and `defense` are the Sides as the action generated
 * them; during a return the receiving Team (`defense`) has the ball.
 */
export function withFoulDuringPlay(input: {
  choice: string;
  action: GeneratedAction;
  state: GameStateValues;
  offense: Side;
  defense: Side;
  preview: Preview;
  random: Random;
}): GeneratedAction {
  const { choice, action, state, offense, defense, preview, random } = input;
  let fouls: Foul[] = [];
  for (const phase of phases(choice, action)) {
    const returning = phase === 'kickoffReturn' || phase === 'puntReturn';
    fouls = drawFouls(random, phase, returning ? defense : offense, returning ? offense : defense);
    if (fouls.length > 0) break;
  }
  const [first, second] = fouls;
  if (!first) return action;
  const plain = preview(action);
  if (plain instanceof Error) throw plain;
  const end: ActionEnd = {
    possessionTeamId: plain.resultingState.possessionTeamId,
    yardsToGoal: plain.resultingState.yardsToGoal,
    scored: plain.resultingState.homeScore !== state.homeScore || plain.resultingState.awayScore !== state.awayScore,
  };
  const single = () => foulChoice(duringPlayOptions({ foul: first, action, state, end, random }), state);
  if (!second) return choosePenaltyOption(single(), state, preview, random);
  const offended = first.foulingTeam === second.foulingTeam ? otherTeam(state, first.foulingTeam) : undefined;
  const double = { offended, actions: doubleFoulActions({ fouls: [first, second], action, state, end, random }) };
  // When the Rulebook accepts no record of both fouls, the first stands alone.
  return choosePenaltyOption(double, state, preview, random, single);
}

const otherTeam = (state: GameStateValues, team: TeamId) =>
  team === state.homeTeamId ? state.awayTeamId : state.homeTeamId;

/** The records the offended Team chooses from; with offsetting fouls there is no offended Team and one record. */
export interface FoulChoice {
  offended: TeamId | undefined;
  actions: readonly GeneratedAction[];
}

/** One foul's choice: accept it, or decline it where the action can stand. */
export function foulChoice(options: FoulOptions, state: GameStateValues): FoulChoice {
  return {
    offended: otherTeam(state, options.foul.foulingTeam),
    actions: [options.accepted, ...(options.declined ? [options.declined] : [])],
  };
}

/** The option the offended Team prefers among those the Rulebook accepts. */
export function choosePenaltyOption(
  choice: FoulChoice,
  state: GameStateValues,
  preview: Preview,
  random: Random,
  fallback?: () => FoulChoice,
): GeneratedAction {
  const candidates = choice.actions
    .map(action => ({ action, result: preview(action) }))
    .filter((candidate): candidate is { action: GeneratedAction; result: RulebookResult } => {
      if (candidate.result instanceof Error && process.env.DEBUG_FOULS)
        console.error(
          `${candidate.action.events
            .filter(e => e.eventName === 'flag')
            .map(e => e.eventDetails)
            .join('+')}: ${candidate.result.message}`,
        );
      return !(candidate.result instanceof Error);
    });
  if (candidates.length === 0) {
    if (fallback) return choosePenaltyOption(fallback(), state, preview, random);
    throw new RangeError('The Rulebook rejects every record of the foul');
  }
  const offended = choice.offended ?? state.possessionTeamId;
  const scored = candidates.map(candidate => ({ ...candidate, score: score(candidate.result, state, offended) }));
  const best = scored.reduce(
    (top, next) => (compare(next.score, top.score) > 0 ? next : top),
    scored[0] as (typeof scored)[number],
  );
  const ties = scored.filter(candidate => compare(candidate.score, best.score) === 0);
  return random.choice(ties).action;
}

function compare(a: readonly number[], b: readonly number[]): number {
  for (let index = 0; index < a.length; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * GameSim's ordering for the offended Team, best first: touchdown or two-point points gained, possession gained, a
 * first down, any points, the opponent left with a long 4th down, field position, Down, and distance to gain.
 */
function score(result: RulebookResult, initial: GameStateValues, team: TeamId): number[] {
  const after = result.resultingState;
  const home = team === initial.homeTeamId;
  const gained = home ? after.homeScore - initial.homeScore : after.awayScore - initial.awayScore;
  const conceded = home ? after.awayScore - initial.awayScore : after.homeScore - initial.homeScore;
  const touchdownLike = (points: number) => (points === 6 || points === 2 ? points : 0);
  const ours = after.possessionTeamId === team;
  const possession =
    ours && initial.possessionTeamId !== team ? 1 : !ours && initial.possessionTeamId === team ? -1 : 0;
  const firstDown =
    after.possessionTeamId === initial.possessionTeamId &&
    after.down === 1 &&
    (initial.down ?? 1) > 1 &&
    after.yardsToGoal <= initial.yardsToGoal
      ? ours
        ? 1
        : -1
      : 0;
  const longFourth =
    after.down === 4 && (after.yardsToGoal >= 65 || (after.yardsToDown ?? 0) > 2) ? (ours ? -1 : 1) : 0;
  const side = ours ? 1 : -1;
  return [
    touchdownLike(gained) - touchdownLike(conceded),
    possession,
    firstDown,
    gained > 0 ? gained : -conceded,
    longFourth,
    side * (100 - after.yardsToGoal),
    -side * (after.down ?? 0),
    -side * (after.yardsToDown ?? 0),
  ];
}
