import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parseGameState, parsePlayer } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { parsePlayRow } from '../src/rows.ts';
import type { ActionEvent } from '../src/rulebook/types.ts';
import { createRulebook } from '../src/rulebook.ts';
import { dbTest } from './support/db-test.ts';
import { buildKickoffTouchbackFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers, documentedBranches, makePlayCase } from './support/play-cases.ts';
import { withStoredGame } from './support/stored-game.ts';

const rulebook = createRulebook({ game: caseGame, toss: () => 'home' });

test('a Rush reaching the line to gain starts a new series in the same Drive', () => {
  const { events, plays } = makePlayCase('rush', ['snap', 'handoff', 'run', 'tackleInbounds']);
  const initialState = {
    ...rulebook.openingSetup.initialState,
    down: 2,
    yardsToDown: 8,
    yardsToGoal: 40,
    clockSecondsRemaining: 412,
  } as const;
  const result = rulebook.adjudicatePlay({
    initialState,
    events,
    lastUsedPlayId: 5,
    startingPlayType: 'rush',
    elapsedClockSeconds: 4,
    driveContext: { lastDriveNumber: 2, active: { possessionTeamId: caseGame.homeTeamId, lastPlayOrder: 3 } },
  });
  assert.deepEqual(result.plays, [
    { ...plays[0], playId: 6, driveNumber: 2, playOrder: 4, playDurationSeconds: 4, clockRunStopAfterPlay: 'running' },
  ]);
  assert.equal(result.resultingState.yardsToGoal, 32);
  assert.equal(result.resultingState.down, 1);
  assert.equal(result.resultingState.yardsToDown, 10);
  assert.equal(result.resultingState.clockSecondsRemaining, 408);
  assert.equal(result.resultingState.clockRunStopStatus, 'running');
});

test('an incomplete Pass stops the Clock without moving the ball to the intended target', () => {
  const { events, plays } = makePlayCase('pass', ['snap', 'dropback', 'passIncomplete'], { eventYards: { 2: 19 } });
  const result = rulebook.adjudicatePlay({
    initialState: { ...rulebook.openingSetup.initialState, down: 2, yardsToDown: 8, yardsToGoal: 40 },
    events,
    lastUsedPlayId: 4,
    startingPlayType: 'pass',
    elapsedClockSeconds: 3,
    driveContext: { lastDriveNumber: 1, active: { possessionTeamId: caseGame.homeTeamId, lastPlayOrder: 3 } },
  });
  assert.deepEqual(result.plays, [
    { ...plays[0], playId: 5, playOrder: 4, playDurationSeconds: 3, clockRunStopAfterPlay: 'stopped' },
  ]);
  assert.equal(result.resultingState.yardsToGoal, 40);
  assert.equal(result.resultingState.down, 3);
  assert.equal(result.resultingState.yardsToDown, 8);
  assert.equal(result.resultingState.clockSecondsRemaining, 897);
});

test('a touchdown gives the scoring Team both independently placed Conversion options', () => {
  const { events } = makePlayCase('pass', ['snap', 'dropback', 'passComplete', 'touchdown']);
  const result = rulebook.adjudicatePlay({
    initialState: { ...rulebook.openingSetup.initialState, down: 1, yardsToDown: 8, yardsToGoal: 8 },
    events,
    lastUsedPlayId: 1,
    startingPlayType: 'pass',
    elapsedClockSeconds: 4,
    driveContext: { lastDriveNumber: 0 },
  });
  assert.equal(result.resultingState.homeScore, 6);
  assert.equal(result.resultingState.awayScore, 0);
  assert.equal(result.resultingState.clockRunStopStatus, 'stopped');
  assert.deepEqual(result.allowedPlayTypes, new Set(['extraPoint', 'twoPointConversion', 'clock']));
  assert.equal(result.nextPlaySetups?.get('extraPoint')?.yardsToGoal, 15);
  const twoPointSetup = result.nextPlaySetups?.get('twoPointConversion');
  assert.equal(twoPointSetup?.yardsToGoal, 2);
  assert.equal(twoPointSetup?.possessionTeamId, caseGame.homeTeamId);
  assert.equal(twoPointSetup?.down, null);
  assert.equal(twoPointSetup?.clockSecondsRemaining, 896);
});

test('a sack safety scores for the opponent and sets up the safety Kickoff', () => {
  const { events } = makePlayCase('pass', ['snap', 'dropback', 'sack', 'tackleInbounds', 'safety'], {
    eventYards: { 2: -5 },
  });
  const result = rulebook.adjudicatePlay({
    initialState: { ...rulebook.openingSetup.initialState, down: 2, yardsToDown: 10, yardsToGoal: 95 },
    events,
    lastUsedPlayId: 3,
    startingPlayType: 'pass',
    elapsedClockSeconds: 3,
    driveContext: { lastDriveNumber: 1, active: { possessionTeamId: caseGame.homeTeamId, lastPlayOrder: 2 } },
  });
  assert.equal(result.plays[0]?.yardGain, -5);
  assert.equal(result.plays[0]?.possessionTeamId, caseGame.homeTeamId);
  assert.equal(result.resultingState.homeScore, 0);
  assert.equal(result.resultingState.awayScore, 2);
  // The action ends with CLE downed in its end zone; the safety Kickoff is the next Play's setup.
  assert.equal(result.resultingState.possessionTeamId, caseGame.homeTeamId);
  assert.equal(result.resultingState.yardsToGoal, 100);
  assert.equal(result.resultingState.clockRunStopStatus, 'stopped');
  assert.deepEqual(result.allowedPlayTypes, new Set(['kickoff', 'clock']));
  const kickoff = result.nextPlaySetups?.get('kickoff');
  assert.deepEqual(
    [kickoff?.possessionTeamId, kickoff?.yardsToGoal, kickoff?.down, kickoff?.clockRunStopStatus, kickoff?.awayScore],
    [caseGame.awayTeamId, 20, null, 'stopped', 2],
  );
});

const rushOpenings = [
  ['snap', 'handoff', 'run'],
  ['snap', 'run'],
  ['snap', 'dropback', 'run'],
];
const completion = ['snap', 'dropback', 'passComplete'];
const sack = ['snap', 'dropback', 'sack'];
const cases: readonly {
  type: 'rush' | 'pass';
  branch: readonly string[];
  start: number;
  gain: number;
  spot: number;
  clock: 'running' | 'stopped';
  points?: readonly [number, number];
}[] = [
  ...rushOpenings.flatMap(
    opening =>
      [
        { type: 'rush', branch: [...opening, 'tackleInbounds'], start: 40, gain: 8, spot: 32, clock: 'running' },
        { type: 'rush', branch: [...opening, 'playerOutbounds'], start: 40, gain: 8, spot: 32, clock: 'running' },
        {
          type: 'rush',
          branch: [...opening, 'touchdown'],
          start: 8,
          gain: 8,
          spot: 0,
          clock: 'stopped',
          points: [6, 0],
        },
        {
          type: 'rush',
          branch: [...opening, 'tackleInbounds', 'safety'],
          start: 98,
          gain: -2,
          spot: 20,
          clock: 'stopped',
          points: [0, 2],
        },
      ] as const,
  ),
  { type: 'rush', branch: ['snap', 'kneel'], start: 40, gain: -1, spot: 41, clock: 'running' },
  { type: 'pass', branch: [...completion, 'tackleInbounds'], start: 40, gain: 8, spot: 32, clock: 'running' },
  { type: 'pass', branch: [...completion, 'playerOutbounds'], start: 40, gain: 8, spot: 32, clock: 'running' },
  { type: 'pass', branch: [...completion, 'touchdown'], start: 8, gain: 8, spot: 0, clock: 'stopped', points: [6, 0] },
  {
    type: 'pass',
    branch: [...completion, 'tackleInbounds', 'safety'],
    start: 98,
    gain: -2,
    spot: 20,
    clock: 'stopped',
    points: [0, 2],
  },
  { type: 'pass', branch: [...sack, 'tackleInbounds'], start: 40, gain: -7, spot: 47, clock: 'running' },
  {
    type: 'pass',
    branch: [...sack, 'tackleInbounds', 'safety'],
    start: 93,
    gain: -7,
    spot: 20,
    clock: 'stopped',
    points: [0, 2],
  },
  { type: 'pass', branch: ['snap', 'dropback', 'passIncomplete'], start: 40, gain: 0, spot: 40, clock: 'stopped' },
] as const;

test('the scrimmage cases cover all catalogue branches without fumbles', () => {
  for (const type of ['rush', 'pass'] as const) {
    const expected = documentedBranches(type)
      .filter(branch => !branch.includes('fumble'))
      .map(branch => branch.join(' '));
    const covered = cases.filter(example => example.type === type).map(example => example.branch.join(' '));
    assert.deepEqual(new Set(covered), new Set(expected));
  }
});

const scrimmageVariants = cases.flatMap(example => {
  const endingIndex = example.branch.findIndex(name => name === 'tackleInbounds' || name === 'playerOutbounds');
  if (endingIndex < 0) return [example];
  const ending = example.branch[endingIndex] === 'playerOutbounds' ? 'playerOutbounds(T)' : 'tackleInbounds';
  return [
    example,
    {
      ...example,
      branch: [
        ...example.branch.slice(0, endingIndex),
        'tackleAssist',
        ending,
        ...example.branch.slice(endingIndex + 1),
      ],
    },
  ];
});

for (const { type, branch, start, gain, spot, clock, points } of scrimmageVariants) {
  const sequence = branch.join(' → ');
  test(`Rulebook adjudicates ${type}: ${sequence}`, () => {
    const movementIndex = branch.findIndex(name => name === 'run' || name === 'passComplete' || name === 'sack');
    const options = points?.[1] === 2 && gain === -2 ? { eventYards: { [movementIndex]: -2 } } : undefined;
    const fixture = makePlayCase(type, branch, options);
    const result = rulebook.adjudicatePlay({
      initialState: {
        ...rulebook.openingSetup.initialState,
        down: 1,
        yardsToDown: Math.min(10, start),
        yardsToGoal: start,
      },
      events: fixture.events,
      lastUsedPlayId: 1,
      startingPlayType: type,
      elapsedClockSeconds: 4,
      driveContext: { lastDriveNumber: 0 },
    });
    const [play] = result.plays;
    assert.deepEqual(play, {
      ...fixture.plays[0],
      playId: 2,
      yardGain: gain,
      playDurationSeconds: 4,
      clockRunStopAfterPlay: clock,
    });
    assert.deepEqual(
      result.events,
      fixture.events.map(event => ({ ...event, playId: 2 })),
    );
    const safety = points?.[1] === 2;
    assert.equal((safety ? result.nextPlaySetups?.get('kickoff') : result.resultingState)?.yardsToGoal, spot);
    assert.equal(result.resultingState.down, points ? null : 2);
    assert.equal(result.resultingState.clockSecondsRemaining, 896);
    assert.equal(result.resultingState.clockRunStopStatus, clock);
    assert.deepEqual([result.resultingState.homeScore, result.resultingState.awayScore], points ?? [0, 0]);
  });
}

test('a called Pass can become a Rush, with a goal-to-go first down and an optional tackle assist', () => {
  const { events } = makePlayCase('rush', ['snap', 'dropback', 'run', 'tackleAssist', 'tackleInbounds']);
  const result = rulebook.adjudicatePlay({
    initialState: { ...rulebook.openingSetup.initialState, down: 4, yardsToDown: 7, yardsToGoal: 12 },
    events,
    lastUsedPlayId: 5,
    startingPlayType: 'pass',
    elapsedClockSeconds: 6,
    driveContext: { lastDriveNumber: 1, active: { possessionTeamId: caseGame.homeTeamId, lastPlayOrder: 4 } },
  });
  assert.equal(result.plays[0]?.playType, 'rush');
  assert.equal(result.plays[0]?.yardGain, 8);
  assert.equal(result.resultingState.down, 1);
  assert.equal(result.resultingState.yardsToDown, 4);
  assert.equal(result.resultingState.yardsToGoal, 4);
});

dbTest('the opening touchback feeds the first Rush and both Plays survive recording', async () => {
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
  const action = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const rush = rulebook.adjudicatePlay({
    initialState: opening.resultingState,
    startingPlayType: 'rush',
    lastUsedPlayId: 1,
    elapsedClockSeconds: 5,
    driveContext: { lastDriveNumber: 0 },
    events: action.events,
  });
  assert.equal(rush.resultingState.yardsToGoal, 57);
  assert.equal(rush.resultingState.down, 2);
  assert.equal(rush.resultingState.yardsToDown, 2);
  assert.equal(rush.resultingState.clockSecondsRemaining, 895);
  const plays = [...opening.plays, ...rush.plays];
  await withStoredGame(
    {
      game: fixture.game,
      players: [kicker, ...casePlayers],
      plays,
      events: [...opening.events, ...rush.events],
      states: [...fixture.states, parseGameState({ ...opening.resultingState, playId: 2, gameStateSequence: 2 })],
    },
    async db => {
      const rows = (await db.runAndReadAll('SELECT * FROM fact_plays ORDER BY play_id')).getRowObjectsJson();
      assert.deepEqual(rows.map(parsePlayRow), plays);
    },
  );
});

test('new and stored Rushes reject Event Yards on the tackle for the same reason', () => {
  const fixture = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const events = fixture.events.map(event =>
    event.eventName === 'tackleInbounds' ? parseEvent({ ...event, eventYards: 2 }) : event,
  );
  const fault = /Scrimmage ending cannot carry Event Yards/;
  assert.throws(
    () =>
      rulebook.adjudicatePlay({
        initialState: { ...rulebook.openingSetup.initialState, down: 1, yardsToDown: 10, yardsToGoal: 65 },
        events,
        lastUsedPlayId: 1,
        startingPlayType: 'rush',
        elapsedClockSeconds: 4,
        driveContext: { lastDriveNumber: 0 },
      }),
    fault,
  );
  assert.throws(() => checkEvents({ ...fixture, events }), fault);
});

test('new and stored Passes reject a sack ending out of bounds for the same reason', () => {
  const fixture = makePlayCase('pass', ['snap', 'dropback', 'sack', 'playerOutbounds']);
  const fault = /Sack requires inbounds tackle/;
  assert.throws(
    () =>
      rulebook.adjudicatePlay({
        initialState: { ...rulebook.openingSetup.initialState, down: 1, yardsToDown: 10, yardsToGoal: 65 },
        events: fixture.events,
        lastUsedPlayId: 1,
        startingPlayType: 'pass',
        elapsedClockSeconds: 4,
        driveContext: { lastDriveNumber: 0 },
      }),
    fault,
  );
  assert.throws(() => checkEvents(fixture), fault);
});

test('out of bounds restarts the Clock on the ready signal except in the late windows (NFLRB 4-3-2(a))', () => {
  const fixture = makePlayCase('rush', ['snap', 'handoff', 'run', 'playerOutbounds']);
  const clockAfter = (period: 'Q1' | 'Q2' | 'Q4', clockSecondsRemaining: number, elapsedClockSeconds: number) =>
    rulebook.adjudicatePlay({
      initialState: {
        ...rulebook.openingSetup.initialState,
        period,
        clockSecondsRemaining,
        clockRunStopStatus: 'running',
        down: 1,
        yardsToDown: 10,
        yardsToGoal: 40,
      },
      events: fixture.events,
      lastUsedPlayId: 1,
      startingPlayType: 'rush',
      elapsedClockSeconds,
      driveContext: { lastDriveNumber: 0 },
    }).resultingState.clockRunStopStatus;
  for (const [period, clock, elapsed, expected] of [
    ['Q1', 60, 5, 'running'], // no late window in the first or third period
    ['Q2', 200, 5, 'running'], // before the two-minute warning
    ['Q2', 124, 5, 'stopped'], // out of bounds after the two-minute warning
    ['Q4', 330, 40, 'running'], // went out before the last five minutes; the Clock ran after the ready signal
    ['Q4', 400, 5, 'running'], // before the last five minutes
    ['Q4', 303, 5, 'stopped'], // inside the last five minutes
  ] as const)
    assert.equal(clockAfter(period, clock, elapsed), expected, `${period} ${clock}s, ${elapsed}s`);
  // After a change of possession the Clock waits for the snap.
  const turnover = makePlayCase('rush', [
    'snap',
    'handoff',
    'run',
    'fumble',
    'fumbleLost(B)',
    'possessionChange',
    'fumbleReturn',
    'playerOutbounds',
  ]);
  const result = rulebook.adjudicatePlay({
    initialState: { ...rulebook.openingSetup.initialState, down: 1, yardsToDown: 10, yardsToGoal: 40 },
    events: turnover.events,
    lastUsedPlayId: 1,
    startingPlayType: 'rush',
    elapsedClockSeconds: 5,
    driveContext: { lastDriveNumber: 0 },
  });
  assert.equal(result.resultingState.clockRunStopStatus, 'stopped');
});

test('the Rulebook ignores an injury Event and records it last on the action Play', () => {
  const { events } = makePlayCase('rush', ['snap', 'handoff', 'run', 'tackleInbounds']);
  const tackle = events.at(-1);
  assert.ok(tackle?.relatedPlayerId);
  const injury = {
    ...tackle,
    eventId: events.length + 1,
    eventOrder: events.length + 1,
    eventName: 'injury',
    eventDetails: 'Ankle',
    eventYards: null,
    isPlayStart: false,
    isPlayEnd: true,
    mainPlayerId: null,
  } as const;
  // The run takes the last 4 seconds of Q1, so a Clock Play follows the action Play.
  const input = (actionEvents: readonly ActionEvent[]) =>
    rulebook.adjudicatePlay({
      initialState: {
        ...rulebook.openingSetup.initialState,
        down: 2,
        yardsToDown: 8,
        yardsToGoal: 40,
        clockSecondsRemaining: 4,
      },
      events: actionEvents,
      lastUsedPlayId: 5,
      startingPlayType: 'rush',
      elapsedClockSeconds: 4,
      driveContext: { lastDriveNumber: 2, active: { possessionTeamId: caseGame.homeTeamId, lastPlayOrder: 3 } },
    });
  const plain = input(events);
  const hurt = input([...events.map(event => (event === tackle ? { ...event, isPlayEnd: false } : event)), injury]);
  assert.deepEqual(hurt.plays, plain.plays);
  assert.deepEqual(hurt.resultingState, plain.resultingState);
  assert.deepEqual(
    hurt.plays.map(play => play.playType),
    ['rush', 'clock'],
  );
  const actionEvents = hurt.events.filter(event => event.playId === 6);
  assert.deepEqual(
    actionEvents.map(event => [event.eventName, event.eventOrder, event.isPlayEnd]),
    [
      ['snap', 1, false],
      ['handoff', 2, false],
      ['run', 3, false],
      ['tackleInbounds', 4, false],
      ['injury', 5, true],
    ],
  );
  assert.deepEqual(
    hurt.events.filter(event => event.playId !== 6),
    plain.events.filter(event => event.playId !== 6),
  );
});
