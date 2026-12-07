import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  beforeSnapOptions,
  doubleFoulActions,
  duringPlayOptions,
  FOULS,
  type Foul,
  type FoulKind,
  type FoulPhase,
} from '../src/action-generator/fouls.ts';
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
import { choosePenaltyOption, foulChoice } from '../src/play-sheet/penalty-choice.ts';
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

/** The phases of a generated action in which a foul can happen. */
function foulPhases(kind: Kind, names: readonly string[]): FoulPhase[] {
  if (kind === 'run' || kind === 'scramble' || (kind === 'pass' && names.includes('run'))) return ['run'];
  if (kind === 'pass') return ['pass'];
  if (kind === 'punt') return names.includes('puntReturn') ? ['punt', 'puntReturn'] : ['punt'];
  if (kind === 'kickoff') return names.includes('kickoffReturn') ? ['kickoffReturn'] : [];
  if (kind === 'fieldGoal') return ['fieldGoal'];
  return [];
}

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
    const { starting, formation, generate } = kinds[kind];
    const { state, offense, defense } = situation(random, kind);
    const onField = personnel.fill(formation, offense, defense, random);
    const context = actionContext({ state, onField, random, energy: id => personnel.energy(id), offense });
    const action = generate(context, state);
    const names = action.events.map(event => event.eventName);
    const beforeSnap = kind !== 'kickoff' && random.chance(0.25);
    const during = foulPhases(kind, names);
    if (!beforeSnap && during.length === 0) continue;
    const phase: FoulPhase = beforeSnap ? 'beforeSnap' : random.choice(during);
    const kindOfFoul = random.choice(FOULS.filter(foul => foul.phases.includes(phase)));
    const returning = phase === 'kickoffReturn' || phase === 'puntReturn';
    const possession = returning ? context.defense : context.offense;
    const foulFor = (foulKind: FoulKind): Foul => {
      const by = foulKind.side === 'offense' ? possession : returning ? context.offense : context.defense;
      return { kind: foulKind, phase, fouler: random.choice([...by.lineup.values()].flat()), foulingTeam: by.team };
    };
    const foul = foulFor(kindOfFoul);
    const preview = (generated: typeof action) => {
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
    const plain = preview(action);
    assert.ok(!(plain instanceof Error), `${kind}: ${names.join(' → ')}`);
    const options = beforeSnap
      ? beforeSnapOptions(foul, state)
      : duringPlayOptions({
          foul,
          action,
          state,
          end: {
            possessionTeamId: plain.resultingState.possessionTeamId,
            yardsToGoal: plain.resultingState.yardsToGoal,
            scored: plain.resultingState.homeScore + plain.resultingState.awayScore > state.homeScore + state.awayScore,
          },
          random,
        });
    if (preview(options.accepted) instanceof Error) acceptRejected++;
    if (!beforeSnap) {
      // A second foul in the same phase: offsetting when by the other Team, else the offended Team picks one.
      const second = foulFor(random.choice(FOULS.filter(foul => foul.phases.includes(phase))));
      const end = {
        possessionTeamId: plain.resultingState.possessionTeamId,
        yardsToGoal: plain.resultingState.yardsToGoal,
        scored: plain.resultingState.homeScore + plain.resultingState.awayScore > state.homeScore + state.awayScore,
      };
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
      const chosen = choosePenaltyOption({ offended, actions }, state, preview, random, () =>
        foulChoice(options, state),
      );
      assert.ok(!(preview(chosen) instanceof Error));
    }
    const chosen = choosePenaltyOption(foulChoice(options, state), state, preview, random);
    const result = preview(chosen);
    assert.ok(
      !(result instanceof Error),
      `${phase} ${kindOfFoul.foul}: ${chosen.events.map(e => e.eventName).join(' → ')}`,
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
    events: [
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
    ].map((e, index, all) => ({
      ...e,
      eventId: index + 1,
      eventOrder: index + 1,
      isPlayStart: index === 0,
      isPlayEnd: index === all.length - 1,
    })),
  } as GeneratedAction;
  const preview = (generated: GeneratedAction) => {
    try {
      return rulebook.adjudicatePlay({
        initialState: state,
        events: generated.events,
        lastUsedPlayId: 10,
        startingPlayType: 'pass',
        elapsedClockSeconds: generated.elapsedClockSeconds,
        ...(generated.acceptedFlagIndex === undefined ? {} : { acceptedFlagIndex: generated.acceptedFlagIndex }),
        driveContext: { lastDriveNumber: 3, active: { possessionTeamId: offense, lastPlayOrder: 2 } },
      } as RulebookInput);
    } catch (error) {
      return error as Error;
    }
  };
  const plain = preview(action);
  assert.ok(!(plain instanceof Error), String(plain));
  const choose = (side: 'offense' | 'defense') => {
    const kind = FOULS.find(foul => foul.foul === 'holding' && foul.side === side);
    assert.ok(kind);
    const foul =
      side === 'offense'
        ? { kind, phase: 'pass' as const, fouler: holder, foulingTeam: offense }
        : { kind, phase: 'pass' as const, fouler: tackler, foulingTeam: defense };
    const options = duringPlayOptions({
      foul,
      action,
      state,
      end: { possessionTeamId: offense, yardsToGoal: plain.resultingState.yardsToGoal, scored: false },
      random,
    });
    const chosen = choosePenaltyOption(foulChoice(options, state), state, preview, random);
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
    const kind = FOULS.find(foul => foul.foul === name && foul.side === side);
    assert.ok(kind);
    return side === 'offense'
      ? { kind, phase: 'pass' as const, fouler: holder, foulingTeam: offense }
      : { kind, phase: 'pass' as const, fouler: tackler, foulingTeam: defense };
  };
  const end = { possessionTeamId: offense, yardsToGoal: plain.resultingState.yardsToGoal, scored: false };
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
