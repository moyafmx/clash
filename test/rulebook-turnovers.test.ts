import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Event, type Play, parseGameState, parsePlayer } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { parsePlayRow } from '../src/rows.ts';
import { createRulebook } from '../src/rulebook.ts';
import { dbTest } from './support/db-test.ts';
import { buildKickoffTouchbackFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers, documentedBranches, makePlayCase } from './support/play-cases.ts';
import { withStoredGame } from './support/stored-game.ts';

const rulebook = createRulebook({ game: caseGame, toss: () => 'home' });
const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
const drive = { lastDriveNumber: 2, active: { possessionTeamId: home, lastPlayOrder: 3 } };

/** CLE has second and 8 at its own 40 (60 Yards To Goal) with 10:00 left in Q1. */
function adjudicate(
  type: 'rush' | 'pass',
  sequence: readonly string[],
  options: Parameters<typeof makePlayCase>[2] & {
    start?: number;
    down?: 1 | 2 | 3 | 4;
    toGo?: number;
    seconds?: number;
  } = {},
) {
  const fixture = makePlayCase(type, sequence, options);
  const initialState = {
    ...rulebook.openingSetup.initialState,
    down: options.down ?? 2,
    yardsToDown: options.toGo ?? 8,
    yardsToGoal: options.start ?? 60,
    clockSecondsRemaining: 600,
    clockRunStopStatus: 'running' as const,
  };
  const result = rulebook.adjudicatePlay({
    initialState,
    events: fixture.events,
    lastUsedPlayId: 10,
    startingPlayType: type,
    elapsedClockSeconds: options.seconds ?? 6,
    driveContext: drive,
  });
  return { fixture, initialState, result };
}

/** Each produced record also passes record validation, with the starting spot as its situation. */
function validate(result: { plays: readonly Play[]; events: readonly Event[] }, start: number, end?: number) {
  return checkEvents({
    games: [caseGame],
    players: casePlayers,
    plays: result.plays,
    events: result.events,
    situations: [
      {
        gameId: caseGame.gameId,
        playId: result.plays[0].playId,
        initialYardsToGoal: start,
        ...(end === undefined ? {} : { endingYardsToGoal: end }),
      },
    ],
  });
}

const state = (result: ReturnType<typeof adjudicate>['result']) => {
  const { possessionTeamId, down, yardsToDown, yardsToGoal, clockRunStopStatus, homeScore, awayScore } =
    result.resultingState;
  return { possessionTeamId, down, yardsToDown, yardsToGoal, clockRunStopStatus, homeScore, awayScore };
};
const series = (possessionTeamId: string, yardsToGoal: number, down = 1, yardsToDown = Math.min(10, yardsToGoal)) => ({
  possessionTeamId,
  down,
  yardsToDown,
  yardsToGoal,
});

test('own-Team recoveries keep the original Play Type, Players, and series', () => {
  // Signed movement: run +8 (52), complete +8 (52), sack −7 (67), direct dropback fumble −5 (65).
  const cases = [
    ['rush', ['snap', 'handoff', 'run'], 8],
    ['rush', ['snap', 'run'], 8],
    ['rush', ['snap', 'dropback', 'run'], 8],
    ['pass', ['snap', 'dropback', 'passComplete'], 8],
    ['pass', ['snap', 'dropback', 'sack'], -7],
    ['pass', ['snap', 'dropback'], -5],
  ] as const;
  for (const [type, opening, gain] of cases) {
    const branch = [...opening, 'fumble', 'fumbleRecovered(A)', 'tackleInbounds'];
    const { fixture, result } = adjudicate(type, branch, { down: 3, toGo: 10 });
    assert.deepEqual(
      result.plays,
      [
        {
          ...fixture.plays[0],
          playId: 11,
          driveNumber: 2,
          playOrder: 4,
          playDurationSeconds: 6,
          clockRunStopAfterPlay: 'running',
          yardGain: gain,
        },
      ],
      branch.join(' → '),
    );
    assert.deepEqual(state(result), {
      ...series(home, 60 - gain, 4, 10 - gain),
      clockRunStopStatus: 'running',
      homeScore: 0,
      awayScore: 0,
    });
    validate(result, 60);
  }
});

test('own-Team recovery movement reaches the line to gain or scores', () => {
  const advanced = adjudicate('rush', ['snap', 'run', 'fumble', 'fumbleRecovered(A)', 'tackleInbounds'], {
    eventYards: { 1: 3, 3: 6 },
    namedRecoveryTackles: true,
  });
  assert.equal(advanced.result.plays[0]?.yardGain, 9);
  assert.deepEqual(state(advanced.result), {
    ...series(home, 51),
    clockRunStopStatus: 'running',
    homeScore: 0,
    awayScore: 0,
  });
  validate(advanced.result, 60);

  const scored = adjudicate('pass', ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered(A)', 'touchdown'], {
    eventYards: { 2: 8, 4: 2 },
    start: 10,
    toGo: 10,
  });
  assert.equal(scored.result.plays[0]?.playType, 'pass');
  assert.equal(scored.result.plays[0]?.yardGain, 10);
  assert.deepEqual([scored.result.resultingState.homeScore, scored.result.resultingState.possessionTeamId], [6, home]);
  assert.deepEqual(scored.result.allowedPlayTypes, new Set(['extraPoint', 'twoPointConversion', 'clock']));
  validate(scored.result, 10);

  const twice = adjudicate('pass', [
    'snap',
    'dropback',
    'fumble',
    'fumbleRecovered(A)',
    'fumble',
    'fumbleRecovered(A)',
    'tackleInbounds',
  ]);
  assert.equal(twice.result.plays[0]?.playType, 'pass');
  assert.deepEqual(state(twice.result), {
    ...series(home, 65, 3, 13),
    clockRunStopStatus: 'running',
    homeScore: 0,
    awayScore: 0,
  });
  validate(twice.result, 60);
});

test('effective interceptions reclassify the Pass and give the interceptor’s Team a new series', () => {
  for (const branch of documentedBranches('interception').filter(b => !b.includes('touchback'))) {
    const variants = branch.includes('tackleInbounds')
      ? [branch, [...branch.slice(0, -1), 'tackleAssist', 'tackleInbounds']]
      : branch.includes('playerOutbounds')
        ? [branch, [...branch.slice(0, -1), 'playerOutbounds(T)']]
        : [branch];
    for (const sequence of variants) {
      const touchdown = sequence.includes('touchdown');
      // Intercepted 15 yards downfield (CLE 45); returned 20 toward the CLE goal, or all 55 for a touchdown.
      const { fixture, result } = adjudicate('pass', sequence, touchdown ? { eventYards: { 4: 55 } } : {});
      assert.deepEqual(result.plays, [
        {
          ...fixture.plays[0],
          playId: 11,
          playType: 'interception',
          driveNumber: 2,
          playOrder: 4,
          yardGain: touchdown ? -40 : -5,
          playDurationSeconds: 6,
          clockRunStopAfterPlay: 'stopped',
        },
      ]);
      if (touchdown) {
        assert.deepEqual([result.resultingState.awayScore, result.resultingState.possessionTeamId], [6, away]);
        assert.equal(result.nextPlaySetups?.get('twoPointConversion')?.possessionTeamId, away);
      } else
        assert.deepEqual(state(result), {
          ...series(away, 35),
          clockRunStopStatus: 'stopped',
          homeScore: 0,
          awayScore: 0,
        });
      validate(result, 60);
    }
  }
});

test('an interception touchback awards the interceptor’s Team its own 20, with or without a tackle', () => {
  const opening = ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn'];
  for (const sequence of [
    [...opening, 'touchback'],
    [...opening, 'tackleInbounds', 'touchback'],
  ]) {
    const { result } = adjudicate('pass', sequence, { eventYards: { 2: 60, 4: 0 } });
    // NFLRB 8-7 and 11-6: the 20 is 80 Yards To Goal for NE, 20 for CLE: a 40-yard Play Yard Gain.
    assert.equal(result.plays[0]?.playType, 'interception');
    assert.equal(result.plays[0]?.yardGain, 40);
    assert.deepEqual(state(result), { ...series(away, 80), clockRunStopStatus: 'stopped', homeScore: 0, awayScore: 0 });
    validate(result, 60, 80);
  }
});

test('effective lost fumbles reclassify the original action as Fumble with the recoverer', () => {
  const cases = [
    [['snap', 'handoff', 'run'], 8],
    [['snap', 'run'], 8],
    [['snap', 'dropback', 'run'], 8],
    [['snap', 'dropback', 'passComplete'], 8],
    [['snap', 'dropback'], -5],
    [['snap', 'dropback', 'sack'], -7],
  ] as const;
  for (const [opening, gain] of cases) {
    const sequence = [...opening, 'fumble', 'fumbleLost', 'possessionChange', 'fumbleReturn', 'tackleInbounds'];
    const steps: readonly string[] = opening;
    const type = steps.includes('dropback') && !steps.includes('run') ? 'pass' : 'rush';
    const { fixture, result } = adjudicate(type, sequence);
    // The recoverer returns 20 yards toward the CLE goal: net movement is the action gain minus 20.
    assert.deepEqual(result.plays, [
      {
        ...fixture.plays[0],
        playId: 11,
        playType: 'fumble',
        driveNumber: 2,
        playOrder: 4,
        yardGain: gain - 20,
        playDurationSeconds: 6,
        clockRunStopAfterPlay: 'stopped',
      },
    ]);
    assert.deepEqual(state(result), {
      ...series(away, 100 - (60 - gain + 20)),
      clockRunStopStatus: 'stopped',
      homeScore: 0,
      awayScore: 0,
    });
    validate(result, 60);
  }
});

test('a fumble return touchdown scores for the recovering Team', () => {
  const { result } = adjudicate(
    'rush',
    ['snap', 'handoff', 'run', 'fumble', 'fumbleLost', 'possessionChange', 'fumbleReturn', 'touchdown'],
    {
      eventYards: { 6: 48 },
    },
  );
  assert.equal(result.plays[0]?.yardGain, -40);
  assert.deepEqual([result.resultingState.homeScore, result.resultingState.awayScore], [0, 6]);
  assert.deepEqual(result.allowedPlayTypes, new Set(['extraPoint', 'twoPointConversion', 'clock']));
  assert.equal(result.nextPlaySetups?.get('extraPoint')?.possessionTeamId, away);
  validate(result, 60);
});

test('offensive-fumble touchbacks award the opponent its 20 with or without a recoverer', () => {
  for (const [sequence, related] of [
    [['snap', 'handoff', 'run', 'fumble', 'fumbleLost', 'possessionChange', 'touchback'], 'pl1101'],
    [['snap', 'handoff', 'run', 'fumble', 'possessionChange', 'touchback'], null],
  ] as const) {
    // Fumbled at the 2 after an 8-yard run from the 10; NE takes over at its 20 (NFLRB 7-3-2, 8-7-3).
    const { result } = adjudicate('rush', sequence, { start: 10, toGo: 10 });
    assert.equal(result.plays[0]?.playType, 'fumble');
    assert.equal(result.plays[0]?.mainPlayerId, 'pl1001');
    assert.equal(result.plays[0]?.relatedPlayerId, related);
    assert.equal(result.plays[0]?.yardGain, -10);
    assert.deepEqual(state(result), { ...series(away, 80), clockRunStopStatus: 'stopped', homeScore: 0, awayScore: 0 });
    validate(result, 10, 80);
  }
});

test('a lost fumble after an own recovery stays in one Fumble Play ending with the recovery tackle', () => {
  const { result } = adjudicate('rush', [
    'snap',
    'handoff',
    'run',
    'fumble',
    'fumbleRecovered(A)',
    'fumble',
    'fumbleLost(B)',
    'possessionChange',
    'tackleInbounds',
  ]);
  assert.equal(result.plays.length, 1);
  assert.equal(result.plays[0]?.playType, 'fumble');
  assert.deepEqual([result.plays[0]?.mainPlayerId, result.plays[0]?.relatedPlayerId], ['pl1001', 'pl1101']);
  assert.deepEqual(state(result), { ...series(away, 48), clockRunStopStatus: 'stopped', homeScore: 0, awayScore: 0 });
  validate(result, 60);
});

const splitAction = [
  'snap',
  'dropback',
  'interception',
  'possessionChange',
  'interceptionReturn',
  'fumble',
  'fumbleLost',
  'possessionChange',
  'fumbleReturn',
  'tackleInbounds',
];

test('a lost return fumble splits the action into an Interception and a continuation Fumble', () => {
  const { result } = adjudicate('pass', splitAction, { eventYards: { 8: 10 }, seconds: 11 });
  const [interception, fumble] = result.plays;
  // Intercepted at the NE 45 and returned 20 to the CLE 35; CLE recovers and returns 10 to its 45.
  assert.deepEqual(
    [interception?.playId, interception?.playType, interception?.possessionTeamId, interception?.yardGain],
    [11, 'interception', home, -5],
  );
  assert.deepEqual(
    [
      interception?.driveNumber,
      interception?.playOrder,
      interception?.playDurationSeconds,
      interception?.clockRunStopAfterPlay,
    ],
    [2, 4, 0, 'running'],
  );
  assert.deepEqual(
    [
      fumble?.playId,
      fumble?.playType,
      fumble?.possessionTeamId,
      fumble?.mainPlayerId,
      fumble?.relatedPlayerId,
      fumble?.yardGain,
    ],
    [12, 'fumble', away, 'pl1101', 'pl1001', -10],
  );
  assert.deepEqual(
    [fumble?.driveNumber, fumble?.playOrder, fumble?.playDurationSeconds, fumble?.clockRunStopAfterPlay],
    [null, null, 11, 'stopped'],
  );
  assert.deepEqual(
    result.events.map(e => [e.playId, e.eventOrder, e.eventName, e.isPlayStart, e.isPlayEnd]),
    splitAction.map((name, index) => {
      const second = index >= 5;
      const order = second ? index - 4 : index + 1;
      return [second ? 12 : 11, order, name, order === 1, second ? index === 9 : index === 4];
    }),
  );
  // NFLRB 7-3-1(c): CLE has the ball after a change of possession, so it starts a new series.
  assert.deepEqual(state(result), { ...series(home, 55), clockRunStopStatus: 'stopped', homeScore: 0, awayScore: 0 });
  validate(result, 60);
});

test('a second lost return fumble adds another continuation and returns possession to the original Team', () => {
  const { result } = adjudicate(
    'rush',
    [
      'snap',
      'run',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'tackleInbounds',
    ],
    { eventYards: { 9: 5 } },
  );
  assert.deepEqual(
    result.plays.map(p => [p.playId, p.playType, p.possessionTeamId, p.yardGain, p.playDurationSeconds]),
    [
      [11, 'fumble', home, -12, 0],
      [12, 'fumble', away, -5, 6],
    ],
  );
  assert.deepEqual(state(result), { ...series(home, 67), clockRunStopStatus: 'stopped', homeScore: 0, awayScore: 0 });
});

dbTest('the split action records and round-trips through complete-Game validation and DuckDB', async () => {
  const fixture = buildKickoffTouchbackFixture();
  const kicker = parsePlayer({ ...fixture.players[0], playerId: 'pl1190' });
  const [kickoff, touchback] = fixture.events.map(event => ({ ...event, relatedPlayerId: kicker.playerId }));
  const opening = rulebook.adjudicatePlay({
    ...rulebook.openingSetup,
    startingPlayType: 'kickoff',
    elapsedClockSeconds: 0,
    events: [
      kickoff,
      {
        ...kickoff,
        eventId: 21,
        eventOrder: 2,
        eventName: 'kickFirstTouch',
        eventYards: null,
        relatedPlayerId: null,
        relatedPlayerTeamId: null,
        isPlayStart: false,
      },
      { ...touchback, eventOrder: 3 },
    ],
  });
  const action = makePlayCase('pass', splitAction, { eventYards: { 8: 10 } });
  const split = rulebook.adjudicatePlay({
    initialState: opening.resultingState,
    startingPlayType: 'pass',
    lastUsedPlayId: 1,
    elapsedClockSeconds: 11,
    driveContext: { lastDriveNumber: 0 },
    events: action.events,
  });
  // From CLE's 35, intercepted at midfield and returned 20; CLE recovers and returns 10: first and ten at its 40.
  assert.deepEqual([split.resultingState.possessionTeamId, split.resultingState.yardsToGoal], [home, 60]);
  assert.equal(split.resultingState.clockSecondsRemaining, 889);
  const plays = [...opening.plays, ...split.plays];
  const secondState = parseGameState({ ...opening.resultingState, playId: 2, gameStateSequence: 2 });
  // The continuation's Initial Game State copies the Interception's.
  const states = [...fixture.states, secondState, parseGameState({ ...secondState, playId: 3, gameStateSequence: 3 })];
  const events = [...opening.events, ...split.events];
  checkEvents({ games: [caseGame], players: [kicker, ...casePlayers], plays, events });
  await withStoredGame({ game: fixture.game, players: [kicker, ...casePlayers], plays, events, states }, async db => {
    const rows = (await db.runAndReadAll('SELECT * FROM fact_plays ORDER BY play_id')).getRowObjectsJson();
    assert.deepEqual(rows.map(parsePlayRow), plays);
  });
});

test('a failed fourth down turns the ball over on downs without an Event, stopping the Clock', () => {
  const short = adjudicate('rush', ['snap', 'run', 'tackleInbounds'], {
    down: 4,
    toGo: 3,
    start: 30,
    eventYards: { 1: 2 },
  });
  assert.equal(short.result.plays[0]?.playType, 'rush');
  assert.equal(short.result.plays[0]?.clockRunStopAfterPlay, 'stopped');
  assert.deepEqual(state(short.result), {
    ...series(away, 72),
    clockRunStopStatus: 'stopped',
    homeScore: 0,
    awayScore: 0,
  });

  const incomplete = adjudicate('pass', ['snap', 'dropback', 'passIncomplete'], { down: 4, toGo: 3, start: 30 });
  assert.deepEqual(state(incomplete.result), {
    ...series(away, 70),
    clockRunStopStatus: 'stopped',
    homeScore: 0,
    awayScore: 0,
  });

  const exact = adjudicate('rush', ['snap', 'run', 'tackleInbounds'], {
    down: 4,
    toGo: 3,
    start: 30,
    eventYards: { 1: 3 },
  });
  assert.deepEqual(state(exact.result), {
    ...series(home, 27),
    clockRunStopStatus: 'running',
    homeScore: 0,
    awayScore: 0,
  });

  const goalToGo = adjudicate('rush', ['snap', 'run', 'tackleInbounds'], {
    down: 4,
    toGo: 5,
    start: 5,
    eventYards: { 1: 4 },
  });
  assert.deepEqual(state(goalToGo.result), {
    ...series(away, 99),
    clockRunStopStatus: 'stopped',
    homeScore: 0,
    awayScore: 0,
  });
});

test('new and stored actions reject a backward own recovery that scores for the same reason', () => {
  const fixture = makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered(A)', 'touchdown'], {
    eventYards: { 3: -1 },
  });
  const fault = /Backward recovery movement cannot score directly/;
  assert.throws(
    () =>
      rulebook.adjudicatePlay({
        initialState: { ...rulebook.openingSetup.initialState, down: 1, yardsToDown: 7, yardsToGoal: 7 },
        events: fixture.events,
        lastUsedPlayId: 4,
        startingPlayType: 'rush',
        elapsedClockSeconds: 5,
        driveContext: drive,
      }),
    fault,
  );
  assert.throws(() => checkEvents(fixture), fault);
});

test('new and stored Passes reject an interception beyond the goal line for the same reason', () => {
  const fixture = makePlayCase(
    'pass',
    ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'tackleInbounds'],
    {
      eventYards: { 2: 30 },
    },
  );
  const fault = /Interception distance cannot exceed the goal line/;
  assert.throws(
    () =>
      rulebook.adjudicatePlay({
        initialState: { ...rulebook.openingSetup.initialState, down: 1, yardsToDown: 10, yardsToGoal: 25 },
        events: fixture.events,
        lastUsedPlayId: 4,
        startingPlayType: 'pass',
        elapsedClockSeconds: 5,
        driveContext: drive,
      }),
    fault,
  );
  assert.throws(
    () =>
      checkEvents({
        ...fixture,
        situations: [{ gameId: caseGame.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 25 }],
      }),
    fault,
  );
});

test('a stored Play holding a lost return fumble is rejected; the same Events split for the Rulebook', () => {
  const fixture = makePlayCase('pass', splitAction);
  assert.throws(() => checkEvents(fixture), /Lost fumble during return requires a separate Fumble Play/);
  assert.equal(adjudicate('pass', splitAction).result.plays.length, 2);
});

test('a return fumble recovered by the returning Team stays in the Interception Play', () => {
  const action = [...splitAction.slice(0, 5), 'fumble', 'fumbleRecovered(B)', 'tackleInbounds'];
  const { result } = adjudicate('pass', action);
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.yardGain]),
    [['interception', -5]],
  );
  assert.deepEqual(state(result), { ...series(away, 35), clockRunStopStatus: 'stopped', homeScore: 0, awayScore: 0 });
  validate(result, 60);
});
