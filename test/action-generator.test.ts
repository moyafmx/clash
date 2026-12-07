import assert from 'node:assert/strict';
import { test } from 'node:test';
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
} from '../src/action-generator.ts';
import type { LeagueId, PlayType } from '../src/football-entities.ts';
import { loadSeasonData, prepareGame } from '../src/game-simulation.ts';
import { type FormationKind, preparePersonnel } from '../src/personnel.ts';
import { createRandom } from '../src/random.ts';
import type { GameStateValues, RulebookInput } from '../src/rulebook/types.ts';
import { createRulebook } from '../src/rulebook.ts';
import { documentedBranches } from './support/play-cases.ts';

const data = loadSeasonData();
const scheduledGame = data.scheduledGames[0];
assert.ok(scheduledGame);
const { game, rosters } = prepareGame(scheduledGame, { leagueId: 'SIM1' as LeagueId, players: data.players });
const rulebook = createRulebook({ game, toss: () => 'home' });
const recordedTypes = [
  'kickoff',
  'onsideKick',
  'rush',
  'pass',
  'punt',
  'fieldGoal',
  'extraPoint',
  'twoPointConversion',
  'interception',
  'fumble',
] as const satisfies readonly PlayType[];
const documented = new Map(
  recordedTypes.map(type => [
    type,
    new Set(documentedBranches(type).map(branch => branch.join(' → ').replace(/\([ABT]\)/g, ''))),
  ]),
);

/**
 * The branch tables list base forms. The shared rules also allow an optional `tackleAssist` before a named tackle,
 * the `kickFirstTouch` every new Kickoff inserts, and named out-of-bounds or touchdown endings after a recovery or
 * return where a table lists only the base tackle. The form is matched as written first, then reduced.
 */
function documentedForm(type: PlayType, names: readonly string[]): string | undefined {
  const forms = documented.get(type as (typeof recordedTypes)[number]);
  const kept = names.filter(name => name !== 'tackleAssist' && name !== 'kickFirstTouch');
  const written = kept.join(' → ');
  if (forms?.has(written)) return written;
  const last = kept.length - 1;
  if (
    ['fumbleRecovered', 'fumbleReturn', 'interceptionReturn'].includes(kept[last - 1] ?? '') &&
    ['playerOutbounds', 'touchdown'].includes(kept[last] ?? '')
  )
    kept[last] = 'tackleInbounds';
  const reduced = kept.join(' → ');
  return forms?.has(reduced) ? reduced : undefined;
}

type Kind =
  | 'run'
  | 'scramble'
  | 'kneel'
  | 'pass'
  | 'punt'
  | 'fieldGoal'
  | 'kickoff'
  | 'onsideKick'
  | 'extraPoint'
  | 'twoPointConversion';
const kinds: Record<
  Kind,
  {
    starting: RulebookInput['startingPlayType'];
    formation: FormationKind;
    generate: (c: ReturnType<typeof actionContext>, s: GameStateValues) => GeneratedAction;
  }
> = {
  run: { starting: 'rush', formation: 'normal', generate: generateRush },
  scramble: { starting: 'rush', formation: 'normal', generate: (c, s) => generateRush(c, s, { scramble: true }) },
  kneel: { starting: 'rush', formation: 'normal', generate: generateKneel },
  pass: { starting: 'pass', formation: 'normal', generate: generatePass },
  punt: { starting: 'punt', formation: 'punt', generate: generatePunt },
  fieldGoal: { starting: 'fieldGoal', formation: 'fieldGoal', generate: generateFieldGoal },
  kickoff: { starting: 'kickoff', formation: 'kickoff', generate: generateKickoff },
  onsideKick: { starting: 'onsideKick', formation: 'kickoff', generate: generateOnsideKick },
  extraPoint: { starting: 'extraPoint', formation: 'fieldGoal', generate: generateExtraPoint },
  twoPointConversion: { starting: 'twoPointConversion', formation: 'normal', generate: generateTwoPointConversion },
};
const weights: [Kind, number][] = [
  ['run', 14],
  ['scramble', 2],
  ['kneel', 1],
  ['pass', 18],
  ['punt', 4],
  ['fieldGoal', 4],
  ['kickoff', 4],
  ['onsideKick', 2],
  ['extraPoint', 3],
  ['twoPointConversion', 3],
];

/** A random Q1 situation where `kind` is a legal start: a free kick, a conversion after a touchdown, or a series. */
function situation(random: ReturnType<typeof createRandom>, kind: Kind) {
  const offense = random.chance(0.5) ? game.homeTeamId : game.awayTeamId;
  const defense = offense === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
  const base: GameStateValues = {
    ...rulebook.openingSetup.initialState,
    possessionTeamId: offense,
    period: 'Q1',
    clockSecondsRemaining: random.int(1, 900),
  };
  if (kind === 'kickoff' || kind === 'onsideKick') {
    // The offense here is the kicking Team; a Kickoff starts with the receiving Team in possession.
    const receiverYards = random.chance(0.2) ? 20 : 35;
    const state: GameStateValues = {
      ...base,
      possessionTeamId: kind === 'kickoff' ? defense : offense,
      down: null,
      yardsToDown: null,
      yardsToGoal: kind === 'kickoff' ? receiverYards : 100 - receiverYards,
      clockRunStopStatus: 'stopped',
    };
    return { state, offense, defense };
  }
  if (kind === 'extraPoint' || kind === 'twoPointConversion') {
    const state: GameStateValues = {
      ...base,
      homeScore: offense === game.homeTeamId ? 6 : 0,
      awayScore: offense === game.awayTeamId ? 6 : 0,
      down: null,
      yardsToDown: null,
      yardsToGoal: kind === 'extraPoint' ? 15 : 2,
      clockRunStopStatus: 'stopped',
    };
    return { state, offense, defense };
  }
  const yardsToGoal =
    kind === 'fieldGoal' ? random.int(1, 45) : kind === 'kneel' ? random.int(1, 97) : random.int(1, 99);
  const state: GameStateValues = {
    ...base,
    down: (kind === 'punt' || kind === 'fieldGoal' ? 4 : random.int(1, 4)) as 1 | 2 | 3 | 4,
    yardsToDown: Math.min(random.int(1, 15), yardsToGoal),
    yardsToGoal,
    clockRunStopStatus: 'running',
  };
  return { state, offense, defense };
}

test('5,000 seeded actions of every starting Play Type follow documented branches and the Rulebook accepts them', t => {
  const random = createRandom(4);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const seen = new Map<string, number>();
  for (let index = 0; index < 5000; index++) {
    const kind = random.choice(weights, ([, weight]) => weight)[0];
    const { starting, formation, generate } = kinds[kind];
    const { state, offense, defense } = situation(random, kind);
    const onField = personnel.fill(formation, offense, defense, random);
    const context = actionContext({ state, onField, random, energy: id => personnel.energy(id), offense });
    const action = generate(context, state);
    const names = action.events.map(event => event.eventName);
    assert.ok(action.elapsedClockSeconds >= 0 && action.elapsedClockSeconds <= state.clockSecondsRemaining);
    const driveContext = { lastDriveNumber: 3, active: { possessionTeamId: offense, lastPlayOrder: 2 } };
    const input = {
      initialState: state,
      events: action.events,
      lastUsedPlayId: 10,
      startingPlayType: starting,
      elapsedClockSeconds: action.elapsedClockSeconds,
      ...(starting === 'kickoff' || starting === 'onsideKick' ? {} : { driveContext }),
    } as RulebookInput;
    let recorded: PlayType | undefined;
    try {
      recorded = rulebook.adjudicatePlay(input).plays[0]?.playType;
    } catch (error) {
      assert.fail(`${kind}: ${names.join(' → ')} at ${state.yardsToGoal} to go: ${(error as Error).message}`);
    }
    const form = recorded && documentedForm(recorded, names);
    assert.ok(form, `${kind} recorded as ${recorded}: ${names.join(' → ')}`);
    seen.set(`${recorded}: ${form}`, (seen.get(`${recorded}: ${form}`) ?? 0) + 1);
    personnel.afterPlay(onField);
  }
  const never = [...documented].flatMap(([type, forms]) =>
    [...forms].filter(form => !seen.has(`${type}: ${form}`)).map(form => `${type}: ${form}`),
  );
  t.diagnostic(`documented branches never generated (${never.length}):\n${never.join('\n')}`);
  for (const required of [
    'kickoff: kickoff → touchback',
    'kickoff: kickoff → kickoffReturn → tackleInbounds',
    'onsideKick: onsideKick → onsideKickSuccessful → tackleInbounds',
    'onsideKick: onsideKick → onsideKickFailed → possessionChange → onsideKickReturn → tackleInbounds',
    'rush: snap → handoff → run → tackleInbounds',
    'rush: snap → run → playerOutbounds',
    'rush: snap → dropback → run → tackleInbounds',
    'rush: snap → handoff → run → touchdown',
    'rush: snap → kneel',
    'rush: snap → handoff → run → fumble → fumbleRecovered → tackleInbounds',
    'fumble: snap → handoff → run → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds',
    'pass: snap → dropback → passComplete → tackleInbounds',
    'pass: snap → dropback → passComplete → playerOutbounds',
    'pass: snap → dropback → passComplete → touchdown',
    'pass: snap → dropback → passIncomplete',
    'pass: snap → dropback → sack → tackleInbounds',
    'interception: snap → dropback → interception → possessionChange → interceptionReturn → tackleInbounds',
    'fumble: snap → dropback → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds',
    'punt: snap → punt → possessionChange → puntReturn → tackleInbounds',
    'punt: snap → punt → possessionChange → touchback',
    'fieldGoal: snap → fieldGoalKick → fieldGoalGood',
    'fieldGoal: snap → fieldGoalKick → fieldGoalMissed',
    'extraPoint: snap → extraPointKick → extraPointGood',
    'extraPoint: snap → extraPointKick → extraPointMissed',
    'twoPointConversion: snap → dropback → passComplete → twoPointConversionGood',
    'twoPointConversion: snap → handoff → run → tackleInbounds → twoPointConversionFailed',
    'twoPointConversion: snap → dropback → passIncomplete → twoPointConversionFailed',
  ])
    assert.ok(seen.has(required), `never generated ${required}`);
});
