import assert from 'node:assert/strict';
import { test } from 'node:test';
import { numbered } from '../src/action-generator/action.ts';
import {
  type ActionContext,
  actionContext,
  beforeSnapOptions,
  doubleFoulActions,
  duringPlayOptions,
  FOULS,
  type Foul,
  type FoulEntry,
  type FoulPhase,
  type GeneratedAction,
  generateRush,
  makeChance,
} from '../src/action-generator.ts';
import type { LeagueId, PlayType, TeamId } from '../src/football-entities.ts';
import { loadSeasonData, prepareGame } from '../src/game-simulation.ts';
import { preparePersonnel } from '../src/personnel.ts';
import { actionEnd, choosePenaltyOption, foulChoice } from '../src/play-sheet/penalty-choice.ts';
import { CALLS } from '../src/play-sheet.ts';
import { createRandom } from '../src/random.ts';
import { opposingTeamOf } from '../src/rulebook/shared.ts';
import type { GameStateValues, RulebookInput, RulebookResult } from '../src/rulebook/types.ts';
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

const kinds = {
  ...CALLS,
  scramble: {
    ...CALLS.run,
    generate: (c: ActionContext, s: GameStateValues) => generateRush(c, s, { scramble: true }),
  },
};
type Kind = keyof typeof kinds;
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
  const defense = opposingTeamOf(game, offense);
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
    personnel.afterPlay(onField);
    if (recorded === 'kickoff' && names.includes('fumbleLost')) {
      assert.deepEqual(names.slice(0, 3), ['kickoff', 'kickFirstTouch', 'kickoffReturn']);
      assert.ok(documentedForm('fumble', names.slice(3)));
      continue;
    }
    if (recorded === 'punt' && names.includes('fumbleLost')) {
      assert.deepEqual(names.slice(0, 4), ['snap', 'punt', 'possessionChange', 'puntReturn']);
      assert.ok(documentedForm('fumble', names.slice(4)));
      continue;
    }
    const form = recorded && documentedForm(recorded, names);
    assert.ok(form, `${kind} recorded as ${recorded}: ${names.join(' → ')}`);
    seen.set(`${recorded}: ${form}`, (seen.get(`${recorded}: ${form}`) ?? 0) + 1);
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

/** The Rulebook's result for an action from `state`, or the reason it rejects it. */
const previewFrom =
  (state: GameStateValues, starting: RulebookInput['startingPlayType'], offense: TeamId) =>
  (generated: GeneratedAction): RulebookResult | Error => {
    try {
      return rulebook.adjudicatePlay({
        initialState: state,
        events: generated.events,
        lastUsedPlayId: 10,
        startingPlayType: starting,
        elapsedClockSeconds: generated.elapsedClockSeconds,
        ...(generated.acceptedFlagIndex === undefined ? {} : { acceptedFlagIndex: generated.acceptedFlagIndex }),
        ...(starting === 'kickoff'
          ? {}
          : { driveContext: { lastDriveNumber: 3, active: { possessionTeamId: offense, lastPlayOrder: 2 } } }),
      } as RulebookInput);
    } catch (error) {
      return error as Error;
    }
  };

test('3,000 seeded fouls before and during every fouled phase give the offended Team a choice the Rulebook accepts', () => {
  const random = createRandom(9);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const fouled: Kind[] = ['run', 'scramble', 'pass', 'punt', 'fieldGoal', 'kickoff'];
  let samples = 0;
  let acceptRejected = 0;
  let offsetRejected = 0;
  const offsets = new Set<FoulPhase>();
  const outcomes = new Map<string, number>();
  while (samples < 3000) {
    const kind = random.choice(fouled);
    const { starting, formation, generate, foulsBeforeSnap, foulPhases } = kinds[kind];
    const { state, offense, defense } = situation(random, kind);
    const onField = personnel.fill(formation, offense, defense, random);
    const context = actionContext({ state, onField, random, energy: id => personnel.energy(id), offense });
    const action = generate(context, state);
    const names = action.events.map(event => event.eventName);
    const beforeSnap = foulsBeforeSnap && random.chance(0.25);
    const during = foulPhases(action);
    if (!beforeSnap && during.length === 0) continue;
    const phase: FoulPhase = beforeSnap ? 'beforeSnap' : random.choice(during);
    const foulEntry = random.choice(FOULS.filter(foul => foul.phases.includes(phase)));
    const returning = phase === 'kickoffReturn' || phase === 'puntReturn';
    const possession = returning ? context.defense : context.offense;
    const foulFor = (entry: FoulEntry): Foul => {
      const by = entry.side === 'offense' ? possession : returning ? context.offense : context.defense;
      return { entry, phase, fouler: random.choice([...by.lineup.values()].flat()), foulingTeam: by.team };
    };
    const foul = foulFor(foulEntry);
    const preview = previewFrom(state, starting, offense);
    const plain = preview(action);
    assert.ok(!(plain instanceof Error), `${kind}: ${names.join(' → ')}`);
    const end = actionEnd(plain, state);
    const options = beforeSnap
      ? beforeSnapOptions(foul, state)
      : duringPlayOptions({ foul, action, state, end, random });
    if (preview(options.accepted) instanceof Error) acceptRejected++;
    if (returning && foulEntry.side === 'defense')
      assert.ok(
        !options.accepted.events.some(event => event.eventDetails === 'spotFoul'),
        `${phase} ${foulEntry.foul}: a kicking-Team foul is enforced against the returning Team`,
      );
    if (!beforeSnap) {
      // A second foul in the same phase: offsetting when by the other Team, else the offended Team picks one.
      const second = foulFor(random.choice(FOULS.filter(foul => foul.phases.includes(phase))));
      const actions = doubleFoulActions({ fouls: [foul, second], action, state, end, random });
      if (foul.foulingTeam !== second.foulingTeam) {
        const [offset] = actions;
        assert.ok(offset);
        const names = offset.events.map(event => event.eventName);
        assert.equal(names.indexOf('kickFirstTouch') - names.indexOf('kickoff'), names.includes('kickoff') ? 1 : 0);
        // A replayed Kickoff would cancel kickFirstTouch, which is always recorded, so the first foul stands alone.
        if (preview(offset) instanceof Error) {
          assert.equal(phase, 'kickoffReturn');
          offsetRejected++;
        } else offsets.add(phase);
      }
      const offended =
        foul.foulingTeam === second.foulingTeam ? (foul.foulingTeam === offense ? defense : offense) : undefined;
      const chosen =
        choosePenaltyOption({ offended, actions }, state, preview, random) ??
        choosePenaltyOption(foulChoice(options, state), state, preview, random);
      assert.ok(chosen && !(preview(chosen) instanceof Error));
    }
    const chosen = choosePenaltyOption(foulChoice(options, state), state, preview, random);
    assert.ok(chosen, `${phase} ${foulEntry.foul}: every option rejected`);
    const result = preview(chosen);
    assert.ok(
      !(result instanceof Error),
      `${phase} ${foulEntry.foul}: ${chosen.events.map(e => e.eventName).join(' → ')}`,
    );
    assert.ok(chosen.events.some(event => event.eventName === 'flag'));
    const decision = chosen.events.at(-1)?.eventName ?? '';
    outcomes.set(decision, (outcomes.get(decision) ?? 0) + 1);
    samples++;
  }
  assert.ok(acceptRejected / samples < 0.02, `${acceptRejected} accept options rejected`);
  assert.ok(offsetRejected > 0);
  assert.deepEqual([...offsets].sort(), ['fieldGoal', 'pass', 'punt', 'puntReturn', 'run']);
  assert.ok((outcomes.get('penaltyAccepted') ?? 0) > 1000 && (outcomes.get('penaltyDeclined') ?? 0) > 100);
});

test('on a 40-yard completion the offense declines defensive holding and the defense accepts offensive holding', () => {
  const random = createRandom(2);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const offense = game.homeTeamId;
  const defense = game.awayTeamId;
  const state: GameStateValues = {
    ...rulebook.openingSetup.initialState,
    possessionTeamId: offense,
    period: 'Q1',
    clockSecondsRemaining: 600,
    clockRunStopStatus: 'running',
    down: 2,
    yardsToDown: 8,
    yardsToGoal: 70,
  };
  const onField = personnel.fill('normal', offense, defense, random);
  const context = actionContext({ state, onField, random, energy: () => 1, offense });
  const passer = context.offense.lineup.get('QB')?.[0];
  const receiver = context.offense.lineup.get('WR')?.[0];
  const tackler = context.defense.lineup.get('CB')?.[0];
  const holder = context.offense.lineup.get('OL')?.[0];
  assert.ok(passer && receiver && tackler && holder);
  const event = (eventName: string, extra: object = {}) => ({
    eventId: 0,
    eventOrder: 0,
    eventName,
    isPlayStart: false,
    isPlayEnd: false,
    isRecorded: true,
    eventDetails: null,
    eventYards: null,
    possessionTeamId: offense,
    mainPlayerId: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    ...extra,
  });
  const action = {
    elapsedClockSeconds: 7,
    events: numbered([
      event('snap', {
        mainPlayerId: passer.player.playerId,
        relatedPlayerId: onField.offense.get('OL')?.[0]?.player.playerId,
        relatedPlayerTeamId: offense,
      }),
      event('dropback', { mainPlayerId: passer.player.playerId }),
      event('passComplete', {
        mainPlayerId: passer.player.playerId,
        relatedPlayerId: receiver.player.playerId,
        relatedPlayerTeamId: offense,
        eventYards: 40,
      }),
      event('tackleInbounds', {
        mainPlayerId: receiver.player.playerId,
        relatedPlayerId: tackler.player.playerId,
        relatedPlayerTeamId: defense,
      }),
    ]),
  } as GeneratedAction;
  const preview = previewFrom(state, 'pass', offense);
  const plain = preview(action);
  assert.ok(!(plain instanceof Error), String(plain));
  const end = actionEnd(plain, state);
  const choose = (side: 'offense' | 'defense') => {
    const entry = FOULS.find(foul => foul.foul === 'holding' && foul.side === side);
    assert.ok(entry);
    const foul =
      side === 'offense'
        ? { entry, phase: 'pass' as const, fouler: holder, foulingTeam: offense }
        : { entry, phase: 'pass' as const, fouler: tackler, foulingTeam: defense };
    const options = duringPlayOptions({ foul, action, state, end, random });
    const chosen = choosePenaltyOption(foulChoice(options, state), state, preview, random);
    assert.ok(chosen);
    const result = preview(chosen);
    assert.ok(!(result instanceof Error));
    return { decision: chosen.events.at(-1)?.eventName, result };
  };
  const defensive = choose('defense');
  assert.equal(defensive.decision, 'penaltyDeclined');
  assert.deepEqual(
    defensive.result.plays.map(play => [play.playType, play.yardGain]),
    [['pass', 40]],
  );
  assert.equal(defensive.result.resultingState.yardsToGoal, 30);
  const offensive = choose('offense');
  assert.equal(offensive.decision, 'penaltyAccepted');
  assert.deepEqual(
    [
      offensive.result.resultingState.down,
      offensive.result.resultingState.yardsToDown,
      offensive.result.resultingState.yardsToGoal,
    ],
    [2, 18, 80],
  );
  // Two fouls: by opposing Teams they offset and the Down is replayed; by one Team, the better is accepted.
  const foulBy = (name: string, side: 'offense' | 'defense') => {
    const entry = FOULS.find(foul => foul.foul === name && foul.side === side);
    assert.ok(entry);
    return side === 'offense'
      ? { entry, phase: 'pass' as const, fouler: holder, foulingTeam: offense }
      : { entry, phase: 'pass' as const, fouler: tackler, foulingTeam: defense };
  };
  const [offset] = doubleFoulActions({
    fouls: [foulBy('holding', 'offense'), foulBy('holding', 'defense')],
    action,
    state,
    end,
    random,
  });
  assert.ok(offset);
  const offsetResult = preview(offset);
  assert.ok(!(offsetResult instanceof Error), String(offsetResult));
  assert.equal(offset.events.at(-1)?.eventName, 'penaltiesOffset');
  assert.deepEqual(
    [offsetResult.plays[0]?.playType, offsetResult.resultingState.down, offsetResult.resultingState.yardsToGoal],
    ['penalty', 2, 70],
  );
  const sameTeam = doubleFoulActions({
    fouls: [foulBy('holding', 'offense'), foulBy('passInterference', 'offense')],
    action,
    state,
    end,
    random,
  });
  const chosen = choosePenaltyOption({ offended: defense, actions: sameTeam }, state, preview, random);
  assert.ok(chosen);
  const chosenResult = preview(chosen);
  assert.ok(!(chosenResult instanceof Error), String(chosenResult));
  assert.deepEqual(
    chosen.events.slice(-2).map(event => event.eventName),
    ['penaltyDeclined', 'penaltyAccepted'],
  );
  // Holding and pass interference are both ten yards from the previous spot: second and 18 from the 20.
  assert.deepEqual(
    [
      chosenResult.resultingState.down,
      chosenResult.resultingState.yardsToDown,
      chosenResult.resultingState.yardsToGoal,
    ],
    [2, 18, 80],
  );
});

test('blocked punts stop at the kicking Team’s 1 and exclude the Punt Returner', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'punt');
  const onField = personnel.fill('punt', offense, defense, random);
  assert.deepEqual(onField.formation.defense, { PR: 1, DL: 3, LB: 4, S: 3 });
  const context = actionContext({ state, onField, random, offense, energy: () => 1 });
  for (const [yardsToGoal, expected] of [
    [99, 0],
    [98, -1],
    [70, -15],
  ] as const) {
    const action = kinds.punt.generate(
      { ...context, random: { ...random, next: () => 0 } },
      { ...state, yardsToGoal, clockSecondsRemaining: 1 },
    );
    assert.deepEqual(
      action.events.map(e => e.eventName),
      ['snap', 'punt', 'puntBlocked', 'possessionChange'],
    );
    assert.equal(action.events[1]?.eventYards, expected);
    assert.equal(action.elapsedClockSeconds, 1);
    assert.equal(action.events[2]?.relatedPlayerTeamId, defense);
    assert.notEqual(action.events[2]?.relatedPlayerId, onField.defense.get('PR')?.[0]?.player.playerId);
  }
});

test('field goal blocks use remaining Clock and preserve the kicking Team’s 1', () => {
  const random = createRandom(22);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'fieldGoal');
  const onField = personnel.fill('fieldGoal', offense, defense, random);
  const context = actionContext({ state, onField, random: { ...random, next: () => 0 }, energy: () => 1, offense });
  for (const [yardsToGoal, expected] of [
    [99, 0],
    [98, -1],
    [40, -8],
  ] as const) {
    const action = kinds.fieldGoal.generate(context, { ...state, yardsToGoal, clockSecondsRemaining: 1 });
    assert.deepEqual(
      action.events.map(e => e.eventName),
      ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'],
    );
    assert.equal(action.events[1]?.eventYards, expected);
    assert.equal(action.events[2]?.relatedPlayerTeamId, defense);
    assert.equal(action.elapsedClockSeconds, 1);
  }
});

test('an extra point block ends immediately and credits a defender', () => {
  const random = createRandom(73);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'extraPoint');
  const onField = personnel.fill('fieldGoal', offense, defense, random);
  const context = actionContext({ state, onField, random: { ...random, next: () => 0 }, energy: () => 1, offense });
  const action = kinds.extraPoint.generate(context, state);
  assert.deepEqual(
    action.events.map(e => e.eventName),
    ['snap', 'extraPointKick', 'extraPointBlocked'],
  );
  assert.equal(action.elapsedClockSeconds, 0);
  assert.equal(action.events[2]?.relatedPlayerTeamId, defense);
});

test('kick probabilities stay bounded and never increase with distance', () => {
  const random = createRandom(31);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { offense, defense } = situation(random, 'fieldGoal');
  const kicker = personnel.fill('fieldGoal', offense, defense, random).offense.get('K')?.[0];
  assert.ok(kicker);
  for (const kickingAccuracy of [0, 0.58, 1]) {
    const player = { ...kicker, composites: { ...kicker.composites, kickingAccuracy } };
    let previous = 1;
    for (let yards = 1; yards <= 99; yards++) {
      const chance = makeChance(player, yards);
      assert.ok(chance >= 0 && chance <= previous);
      previous = chance;
    }
  }
});

for (const kind of ['fieldGoal', 'extraPoint'] as const) {
  test(`${kind} caps blocks only when requested and preserves separate ordinary misses`, () => {
    const random = createRandom(31);
    const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
    const { state, offense, defense } = situation(random, kind);
    const onField = personnel.fill('fieldGoal', offense, defense, random);
    const kicker = onField.offense.get('K')?.[0];
    assert.ok(kicker);
    const lineup = new Map(onField.offense);
    lineup.set('K', [{ ...kicker, composites: { ...kicker.composites, kickingPower: 1, kickingAccuracy: 1 } }]);
    const tired = new Set(lineup.get('OL')?.map(p => p.player.playerId));
    const context = actionContext({
      state,
      onField: { ...onField, offense: lineup },
      random,
      energy: id => (tired.has(id) ? 0 : 1),
      offense,
    });
    const outcome = (draw: number, options: { capBlockedKickProbability?: boolean } = {}) =>
      kinds[kind].generate(
        { ...context, ...options, random: { ...random, next: () => draw } },
        { ...state, yardsToGoal: kind === 'fieldGoal' ? 1 : 15 },
      ).events[2]?.eventName;
    // Maximal rush advantage doubles the rates to 0.86% and 1.4%. Miss budgets are 0.5% and 1%.
    const draw = kind === 'fieldGoal' ? 0.006 : 0.012;
    assert.equal(outcome(draw), `${kind}Blocked`);
    assert.equal(outcome(draw, { capBlockedKickProbability: true }), `${kind}Good`);
    assert.equal(outcome(0, { capBlockedKickProbability: true }), `${kind}Blocked`);
    const ordinary = kinds[kind].generate(
      { ...context, offense: { team: offense, lineup: onField.offense }, random: { ...random, next: () => 0.99999 } },
      { ...state, yardsToGoal: 40 },
    );
    assert.equal(ordinary.events[2]?.eventName, `${kind}Missed`);
  });
}

test('field goal block rates change at actual distance boundaries even with a strong kicker', () => {
  const random = createRandom(91);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'fieldGoal');
  const onField = personnel.fill('fieldGoal', offense, defense, random);
  const tired = new Set(onField.offense.get('OL')?.map(p => p.player.playerId));
  const kicker = onField.offense.get('K')?.[0];
  assert.ok(kicker);
  const lineup = new Map(onField.offense);
  lineup.set('K', [{ ...kicker, composites: { ...kicker.composites, kickingPower: 1 } }]);
  const context = actionContext({
    state,
    onField: { ...onField, offense: lineup },
    random,
    energy: id => (tired.has(id) ? 0 : 1),
    offense,
  });
  // With exhausted protection the multiplier is 2. Each draw falls between adjacent bands.
  for (const [distance, draw] of [
    [30, 0.02],
    [40, 0.04],
    [50, 0.05],
    [60, 0.09],
  ] as const) {
    const result = (yards: number) =>
      kinds.fieldGoal.generate(
        { ...context, random: { ...random, next: () => draw } },
        { ...state, yardsToGoal: yards - 18 },
      ).events[2]?.eventName;
    assert.notEqual(result(distance - 1), 'fieldGoalBlocked');
    assert.equal(result(distance), 'fieldGoalBlocked');
  }
});

test('punt block thresholds reflect League calibration and both matchup limits', () => {
  const random = createRandom(92);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'punt');
  const onField = personnel.fill('punt', offense, defense, random);
  for (const [advantage, below, above] of [
    [-0.4, 0.00249, 0.00251],
    [0, 0.00434, 0.00435],
    [0.2, 0.00869, 0.0087],
    [0.4, 0.00999, 0.01001],
  ] as const) {
    const context = actionContext({ state, onField, random, energy: () => 1, offense });
    const unit = (side: ActionContext['offense']) =>
      new Map(
        [...side.lineup].map(([pos, players]) => [
          pos,
          players.map(p => ({
            ...p,
            composites: { ...p.composites, passRushing: 0.5159625 + advantage, passBlocking: 0.5986849 },
          })),
        ]),
      );
    const blocked = (draw: number) =>
      kinds.punt.generate(
        {
          ...context,
          offense: { team: offense, lineup: unit(context.offense) },
          defense: { team: defense, lineup: unit(context.defense) },
          random: { ...random, next: () => draw },
        },
        state,
      ).events[2]?.eventName === 'puntBlocked';
    assert.equal(blocked(below), true);
    assert.equal(blocked(above), false);
  }
});

test('seeded punts cover all nine branches, negative returns and lost return fumbles', () => {
  const random = createRandom(2026);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'punt');
  const onField = personnel.fill('punt', offense, defense, random);
  const context = actionContext({ state, onField, random, offense, energy: () => 1 });
  const seen = new Set<string>();
  let negative = false;
  let lost = false;
  for (let i = 0; i < 5000; i++) {
    const initial = { ...state, yardsToGoal: random.int(40, 99) };
    const action = kinds.punt.generate(context, initial);
    const result = previewFrom(initial, 'punt', offense)(action);
    if (result instanceof Error) throw result;
    const names = action.events.map(e => e.eventName);
    if (names.includes('fumbleLost')) {
      assert.deepEqual(
        result.plays.map(p => p.playType),
        ['punt', 'fumble'],
      );
      lost = true;
    } else {
      const form = documentedForm('punt', names);
      assert.ok(form, names.join(' '));
      seen.add(form);
    }
    negative ||= action.events.some(e => e.eventName === 'puntReturn' && (e.eventYards ?? 0) < 0);
  }
  assert.deepEqual(seen, documented.get('punt'));
  assert.ok(negative && lost);
});

test('designed runs preserve the RB share and favor the best back at the 10 or closer', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'run');
  const onField = personnel.fill(kinds.run.formation, offense, defense, random);
  const backs = personnel.depthCharts.get(offense)?.get('RB');
  const first = backs?.[0];
  const second = backs?.[1];
  assert.ok(first && second);
  const lineup = new Map(onField.offense);
  lineup.set('RB', [
    { ...first, composites: { ...first.composites, rushing: 0.8 } },
    { ...second, composites: { ...second.composites, rushing: 0.4 } },
  ]);
  const context = actionContext({
    state,
    onField: { ...onField, offense: lineup },
    random,
    offense,
    energy: id => (id === first.player.playerId ? 0.45 : 1),
  });
  function weights(roll: number, conversion: boolean, yardsToGoal: number) {
    let result: number[] = [];
    generateRush(
      {
        ...context,
        conversion,
        random: {
          ...random,
          next: () => roll,
          choice(items, weight) {
            if (weight && !result.length) result = items.map(weight);
            return random.choice(items, weight);
          },
        },
      },
      { ...state, yardsToGoal },
    );
    return result;
  }
  for (const [outsideRoll, roll] of [
    [0.1, 0.1],
    [0.35, 0.45],
  ] as const) {
    const normal = weights(outsideRoll, false, 11);
    const conversion = weights(roll, true, 10);
    const goalLine = weights(roll, false, 10);
    assert.deepEqual(goalLine.slice(0, 2), [0.8, 0]);
    assert.deepEqual(goalLine.slice(2), normal.slice(2));
    assert.deepEqual(conversion.slice(0, 2), [0.4, 0.4]);
    assert.ok(Math.abs(normal[0] / normal[1] - 8) < 1e-10);
    assert.ok(Math.abs(normal[0] + normal[1] - 0.8) < 1e-10);
    assert.ok(normal.length > 2);
    assert.deepEqual(conversion.slice(2), weights(0.1, false, 10).slice(2));
  }
  assert.equal(weights(0.849, true, 2).length, 3);
  assert.equal(weights(0.85, true, 2).length, 2);
});

test('the higher RB yardage ceiling excludes scrambles and conversion runs', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'run');
  const onField = personnel.fill(kinds.run.formation, offense, defense, random);
  const context = actionContext({ state, onField, random, offense, energy: () => 1 });
  const draws: number[][] = [];
  const controlled: ActionContext = {
    ...context,
    random: {
      ...random,
      next: () => 0.8,
      truncGauss: (mean, deviation, min, max) => {
        draws.push([deviation, min, max]);
        return mean;
      },
    },
  };
  generateRush(controlled, state);
  generateRush(controlled, state, { scramble: true });
  generateRush({ ...controlled, conversion: true }, state);
  assert.deepEqual(draws, [
    [4.5, -5, 20],
    [6, -5, 15],
    [6, -5, 15],
  ]);
});

test('WR runs favor the best rested specialist and use a separate medium breakaway band', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'run');
  const onField = personnel.fill(kinds.run.formation, offense, defense, random);
  const [first, second] = personnel.depthCharts.get(offense)?.get('WR') ?? [];
  assert.ok(first && second);
  const lineup = new Map(onField.offense);
  const ordinary = { ...first, composites: { ...first.composites, rushing: 0.3 } };
  const specialist = { ...second, composites: { ...second.composites, rushing: 0.4 } };
  lineup.set('WR', [ordinary, specialist]);
  const context = actionContext({ state, onField: { ...onField, offense: lineup }, random, offense, energy: () => 1 });
  function run(roll: number, raw: number, breakaway: number, energy = 1) {
    const draws = [roll, breakaway];
    const action = generateRush(
      {
        ...context,
        energy: id => (id === specialist.player.playerId ? energy : 1),
        random: {
          ...random,
          next: () => draws.shift() ?? 0.8,
          choice: (items, weight) => items.find(item => item === ordinary) ?? random.choice(items, weight),
          truncGauss: () => raw,
          int: (_, max) => max,
        },
      },
      { ...state, yardsToGoal: 60 },
    );
    return action.events.find(event => event.eventName === 'run');
  }
  const sweep = run(0.34, 5, 0.01);
  assert.equal(sweep?.mainPlayerId, specialist.player.playerId);
  assert.equal(sweep?.eventYards, 26);
  assert.equal(run(0.34, 5, 0.01, 0.2)?.mainPlayerId, ordinary.player.playerId);
  assert.equal(run(0.34, 4, 0.1)?.eventYards, 4);
  assert.equal(run(0.34, 5, 0.36)?.eventYards, 5);
  const outside = run(0.36, 5, 0.1);
  assert.ok(lineup.get('RB')?.some(rb => rb.player.playerId === outside?.mainPlayerId));
});

test('medium RB breakaways replace eligible gains and respect the goal line', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'run');
  const onField = personnel.fill(kinds.run.formation, offense, defense, random);
  const context = actionContext({ state, onField, random, offense, energy: () => 1 });
  function gain(raw: number, yardsToGoal: number, roll: number, kind: 'rb' | 'scramble' | 'conversion' = 'rb') {
    const draws = [0.8, roll];
    const action = generateRush(
      {
        ...context,
        conversion: kind === 'conversion',
        random: { ...random, next: () => draws.shift() ?? 0.8, truncGauss: () => raw, int: (_, max) => max },
      },
      { ...state, yardsToGoal },
      { scramble: kind === 'scramble' },
    );
    return action.events.find(e => e.eventName === 'run')?.eventYards;
  }
  assert.equal(gain(6, 60, 0.01), 39);
  assert.equal(gain(9, 16, 0.14), 16);
  assert.equal(gain(9, 15, 0.14), 9);
  assert.equal(gain(5, 60, 0.1), 5);
  assert.equal(gain(10, 60, 0.1), 10);
  assert.equal(gain(7, 60, 0.16), 7);
  assert.equal(gain(7, 60, 0.1, 'scramble'), 7);
  assert.equal(gain(7, 60, 0.1, 'conversion'), 7);
  assert.equal(gain(7, 60, 0), 60);
});

test('completed passes adjust gains by receiver position and field position', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'pass');
  const onField = personnel.fill(kinds.pass.formation, offense, defense, random);
  const context = actionContext({ state, onField, random, offense, energy: () => 1 });

  function gain(
    position: 'WR' | 'TE' | 'RB',
    depth: number,
    roll: number,
    yardsToGoal = 80,
    yardsToDown = 10,
    conversion = false,
    bonus = 0,
  ) {
    const lineup = new Map(context.offense.lineup);
    const receiver = lineup.get(position)?.[0];
    assert.ok(receiver);
    for (const slot of ['WR', 'TE', 'RB'] as const) lineup.delete(slot);
    lineup.set(position, [receiver]);
    const draws: number[] = [];
    const action = kinds.pass.generate(
      {
        ...context,
        offense: { ...context.offense, lineup },
        conversion,
        random: {
          ...random,
          next: () => draws.shift() ?? 0.99,
          int: (_, max) => (max === 109 ? bonus : max),
          truncGauss: () => {
            // Control the deep bonus, skip the speed bonus, complete the pass and avoid an interception.
            draws.push(bonus ? 0 : 0.99, 0.99, 0, 0.99, roll);
            return depth - Math.round((receiver.composites.speed - 0.5) * 6);
          },
        },
      },
      { ...state, yardsToGoal, yardsToDown },
    );
    return action.events.find(e => e.eventName === 'passComplete')?.eventYards;
  }

  assert.equal(gain('WR', 10, 0.1), 46);
  assert.equal(gain('WR', 19, 0.1, 35), 35);
  assert.equal(gain('WR', 15, 0.1, 34), 15);
  assert.equal(gain('WR', 15, 0.2), 9);
  assert.equal(gain('WR', 15, 0.4), 15);
  assert.equal(gain('WR', 60, 0.1), 59);
  assert.equal(gain('TE', 18, 0.5), 15);
  assert.equal(gain('TE', 12, 0.5), 10);
  assert.equal(gain('TE', 12, 0.5, 80, 15), 12);
  assert.equal(gain('TE', 30, 0.5, 30), 30);
  assert.equal(gain('TE', 18, 0.5, 20), 18);
  assert.equal(gain('RB', 15, 0.1), 15);
  assert.equal(gain('RB', 10, 0.1, 40, 10, false, 40), 32);
  assert.equal(gain('RB', 10, 0.1, 39, 10, false, 40), 39);
  assert.equal(gain('RB', 10, 0.1, 80, 10, true, 40), 50);
  assert.equal(gain('WR', 10, 0.1, 80, 10, false, 40), 50);
  assert.equal(gain('WR', 15, 0.2, 80, 10, true), 15);
});

test('ordinary passes share WR weight while keeping RB and TE weights independent', () => {
  const random = createRandom(55);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const { state, offense, defense } = situation(random, 'pass');
  const onField = personnel.fill(kinds.pass.formation, offense, defense, random);
  const context = actionContext({ state, onField, random, offense, energy: () => 1 });
  const lineup = new Map(context.offense.lineup);
  const wr = lineup.get('WR')?.[0];
  const te = lineup.get('TE')?.[0];
  const rb = lineup.get('RB')?.[0];
  assert.ok(wr && te && rb);
  const other = lineup.get('WR')?.[1];
  assert.ok(other);
  lineup.set('WR', [wr, { ...other, composites: { ...wr.composites, gettingOpen: wr.composites.gettingOpen / 4 } }]);
  lineup.set('TE', [{ ...te, composites: wr.composites }]);
  lineup.set('RB', [{ ...rb, composites: wr.composites }]);

  const rating = (0.8 * wr.composites.gettingOpen + 0.2 * wr.composites.catching) / 0.41;
  for (const [yardsToGoal, conversion, rbWeight] of [
    [21, false, 0.75 * rating ** 0.5],
    [20, false, 0.75 * rating ** 1.5],
    [2, true, 0.55],
  ] as const) {
    const weights: number[] = [];
    const controlled: ActionContext = {
      ...context,
      offense: { ...context.offense, lineup },
      conversion,
      random: {
        ...random,
        next: () => 0.99,
        choice(items, weight) {
          if (weight && items[0] === wr) weights.push(...items.map(weight));
          return random.choice(items, weight);
        },
      },
    };
    const miss = kinds.pass
      .generate(controlled, { ...state, yardsToGoal })
      .events.find(event => event.eventName === 'passIncomplete');
    assert.ok(miss);
    assert.equal(miss.relatedPlayerId === null, !conversion);
    assert.equal(weights.length, 4);
    const base: number = wr.composites.gettingOpen ** 1.5;
    const second = base / 8;
    assert.ok(Math.abs(weights[0] + weights[1] - (base + second)) < 1e-12);
    assert.ok(Math.abs(weights[0] - (conversion ? base : 0.6 * base + 0.4 * second)) < 1e-12);
    assert.equal(weights[2], base * (conversion ? 1 : 0.6 * (wr.composites.gettingOpen / 0.556) ** 1.8));
    assert.equal(weights[3], base * rbWeight);
  }
});
