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
  type GeneratedAction,
  RETURN_PHASES,
  type Side,
} from '../action-generator.ts';
import type { TeamId } from '../football-entities.ts';
import type { Random } from '../random.ts';
import { opposingTeamOf } from '../rulebook/shared.ts';
import type { GameStateValues, RulebookResult } from '../rulebook/types.ts';

/** The Rulebook's result for an action, or the reason it rejects it. */
type Preview = (action: GeneratedAction) => RulebookResult | Error;

/** A foul before the snap, drawn before the action is generated. */
export function foulBeforeSnap(input: {
  state: GameStateValues;
  offense: Side;
  defense: Side;
  random: Random;
}): FoulOptions | undefined {
  // A foul before the snap kills the Play, so one is drawn.
  const [foul] = drawFouls(input.random, 'beforeSnap', input.offense, input.defense, 1);
  return foul && beforeSnapOptions(foul, input.state);
}

/**
 * The action as recorded after any foul during it. `offense` and `defense` are the Sides as the action generated
 * them; during a return the receiving Team (`defense`) has the ball.
 */
export function withFoulDuringPlay(input: {
  phases: readonly FoulPhase[];
  action: GeneratedAction;
  state: GameStateValues;
  offense: Side;
  defense: Side;
  preview: Preview;
  random: Random;
}): GeneratedAction {
  const { phases, action, state, offense, defense, preview, random } = input;
  let fouls: Foul[] = [];
  for (const phase of phases) {
    const returning = RETURN_PHASES.has(phase);
    fouls = drawFouls(random, phase, returning ? defense : offense, returning ? offense : defense);
    if (fouls.length > 0) break;
  }
  const [first, second] = fouls;
  if (!first) return action;
  const plain = preview(action);
  if (plain instanceof Error) throw plain;
  const end = actionEnd(plain, state);
  const best = (choice: FoulChoice) => choosePenaltyOption(choice, state, preview, random);
  const bestOfBoth =
    second &&
    best({
      offended: first.foulingTeam === second.foulingTeam ? opposingTeamOf(state, first.foulingTeam) : undefined,
      actions: doubleFoulActions({ fouls: [first, second], action, state, end, random }),
    });
  // When the Rulebook accepts no record of both fouls, the first stands alone.
  const chosen = bestOfBoth ?? best(foulChoice(duringPlayOptions({ foul: first, action, state, end, random }), state));
  if (!chosen) throw new RangeError('The Rulebook rejects every record of the foul');
  return chosen;
}

/** Where the action recorded without a foul left the ball. */
export const actionEnd = (result: RulebookResult, state: GameStateValues): ActionEnd => ({
  possessionTeamId: result.resultingState.possessionTeamId,
  yardsToGoal: result.resultingState.yardsToGoal,
  scored: result.resultingState.homeScore !== state.homeScore || result.resultingState.awayScore !== state.awayScore,
});

/** The records the offended Team chooses from; with offsetting fouls there is no offended Team and one record. */
interface FoulChoice {
  offended: TeamId | undefined;
  actions: readonly GeneratedAction[];
}

/** One foul's choice: accept it, or decline it where the action can stand. */
export function foulChoice(options: FoulOptions, state: GameStateValues): FoulChoice {
  return {
    offended: opposingTeamOf(state, options.foul.foulingTeam),
    actions: [options.accepted, ...(options.declined ? [options.declined] : [])],
  };
}

/** The option the offended Team prefers among those the Rulebook accepts, or none when it rejects them all. */
export function choosePenaltyOption(
  choice: FoulChoice,
  state: GameStateValues,
  preview: Preview,
  random: Random,
): GeneratedAction | undefined {
  const offended = choice.offended ?? state.possessionTeamId;
  const scored = choice.actions.flatMap(action => {
    const result = preview(action);
    return result instanceof Error ? [] : [{ action, score: score(result, state, offended) }];
  });
  const [head, ...rest] = scored;
  if (!head) return undefined;
  const best = rest.reduce((top, next) => (compare(next.score, top.score) > 0 ? next : top), head);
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
 * GameSim's ordering for the offended Team, best first: a touchdown or safety gained, possession gained, a first down,
 * any points, the opponent left with a long 4th down, field position, Down, and distance to gain. Conversions draw no
 * fouls, so 2 points gained here is always a safety.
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
