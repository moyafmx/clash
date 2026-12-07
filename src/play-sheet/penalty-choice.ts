// Fouls on a called Play, and whether the offended Team accepts or declines, ported from GameSim. Each option is
// adjudicated by the Rulebook, which is pure, and the offended Team keeps the best result in GameSim's order.
import {
  type ActionEnd,
  beforeSnapOptions,
  drawFoul,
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
  const foul = drawFoul(input.random, 'beforeSnap', input.offense, input.defense);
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
  let foul: Foul | undefined;
  for (const phase of phases(choice, action)) {
    const returning = phase === 'kickoffReturn' || phase === 'puntReturn';
    foul = drawFoul(random, phase, returning ? defense : offense, returning ? offense : defense);
    if (foul) break;
  }
  if (!foul) return action;
  const plain = preview(action);
  if (plain instanceof Error) throw plain;
  const end: ActionEnd = {
    possessionTeamId: plain.resultingState.possessionTeamId,
    yardsToGoal: plain.resultingState.yardsToGoal,
    scored: plain.resultingState.homeScore !== state.homeScore || plain.resultingState.awayScore !== state.awayScore,
  };
  return choosePenaltyOption(duringPlayOptions({ foul, action, state, end, random }), state, preview, random);
}

/** The option the offended Team prefers among those the Rulebook accepts. */
export function choosePenaltyOption(
  options: FoulOptions,
  state: GameStateValues,
  preview: Preview,
  random: Random,
): GeneratedAction {
  const offended = options.foul.foulingTeam === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
  const candidates = [options.accepted, ...(options.declined ? [options.declined] : [])]
    .map(action => ({ action, result: preview(action) }))
    .filter((candidate): candidate is { action: GeneratedAction; result: RulebookResult } => {
      if (candidate.result instanceof Error && process.env.DEBUG_FOULS)
        console.error(`${options.foul.kind.foul} ${options.foul.phase}: ${candidate.result.message}`);
      return !(candidate.result instanceof Error);
    });
  const first = candidates[0];
  if (!first) throw new RangeError(`The Rulebook rejects every option for ${options.foul.kind.foul}`);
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
