import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkEvents, type Event, type Play, parseEvent, parsePlay } from '../src/football-entities.ts';
import { createRulebook, type RulebookResult } from '../src/rulebook.ts';
import { caseGame, casePlayers, makePlayCase } from './support/play-cases.ts';

const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
// CLE won the toss and received the opening Kickoff.
const rulebook = createRulebook({ game: caseGame, toss: () => 'home' });
type InitialState = Parameters<typeof rulebook.adjudicatePlay>[0]['initialState'];
const base: InitialState = {
  ...rulebook.openingSetup.initialState,
  down: 2,
  yardsToDown: 6,
  yardsToGoal: 40,
  homeScore: 10,
  awayScore: 7,
  homeTimeouts: 1,
  awayTimeouts: 2,
  clockRunStopStatus: 'running',
};
const drive = { lastDriveNumber: 4, active: { possessionTeamId: home, lastPlayOrder: 3 } };

/** CLE runs for 8 yards from the NE 40, using the given seconds. */
function rush(state: Partial<InitialState>, seconds: number, branch = ['snap', 'run', 'tackleInbounds']) {
  const { events } = makePlayCase('rush', branch);
  return rulebook.adjudicatePlay({
    initialState: { ...base, ...state },
    events,
    lastUsedPlayId: 40,
    startingPlayType: 'rush',
    elapsedClockSeconds: seconds,
    driveContext: drive,
  });
}

function validate(result: { plays: readonly Play[]; events: readonly Event[] }) {
  checkEvents({ games: [caseGame], players: casePlayers, plays: result.plays, events: result.events });
}

/** The generated suffix: recorded, playerless, ordered after the football Events, carrying the Play End marker. */
function assertBoundary(result: RulebookResult, names: readonly string[], possessionTeamId: string) {
  const last = result.plays.at(-1);
  const rows = result.events.filter(event => event.playId === last?.playId);
  const generated = rows.slice(-names.length);
  const football = rows.slice(0, -names.length);
  assert.deepEqual(
    generated.map(event => event.eventName),
    names,
  );
  const maxId = Math.max(...football.map(event => event.eventId));
  generated.forEach((event, offset) => {
    assert.deepEqual(
      {
        eventId: event.eventId,
        eventOrder: event.eventOrder,
        possessionTeamId: event.possessionTeamId,
        players: [event.mainPlayerId, event.relatedPlayerId, event.relatedPlayerTeamId],
        details: [event.eventDetails, event.eventYards],
        flags: [event.isRecorded, event.isPlayStart, event.isPlayEnd],
      },
      {
        eventId: maxId + offset + 1,
        eventOrder: football.length + offset + 1,
        possessionTeamId,
        players: [null, null, null],
        details: [null, null],
        flags: [true, false, offset === names.length - 1],
      },
    );
  });
  assert.ok(football.every(event => !event.isPlayEnd));
  validate(result);
}

test('a Play that expires Q1 closes the Period and the situation carries into Q2', () => {
  const result = rush({ period: 'Q1', clockSecondsRemaining: 5 }, 5);
  assert.equal(result.plays[0]?.clockRunStopAfterPlay, 'expired');
  assert.deepEqual(result.endingClock, { period: 'Q1', clockSecondsRemaining: 0, clockRunStopStatus: 'expired' });
  assertBoundary(result, ['endOfPeriod'], home);
  assert.deepEqual(result.resultingState, {
    ...base,
    // Second and 6: the 8-yard run earns a first down.
    down: 1,
    yardsToDown: 10,
    yardsToGoal: 32,
    period: 'Q2',
    clockSecondsRemaining: 900,
    clockRunStopStatus: 'stopped',
  });
  assert.deepEqual(result.allowedPlayTypes, new Set(['rush', 'pass', 'punt', 'fieldGoal']));
});

test('a good Field Goal that expires Q3 carries the free-kick setups into Q4', () => {
  const { events } = makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']);
  const result = rulebook.adjudicatePlay({
    initialState: { ...base, period: 'Q3', down: 4, yardsToGoal: 20, clockSecondsRemaining: 3 },
    events,
    lastUsedPlayId: 40,
    startingPlayType: 'fieldGoal',
    elapsedClockSeconds: 3,
    driveContext: drive,
  });
  assertBoundary(result, ['endOfPeriod'], home);
  assert.deepEqual(result.endingClock, { period: 'Q3', clockSecondsRemaining: 0, clockRunStopStatus: 'expired' });
  assert.deepEqual([result.resultingState.period, result.resultingState.homeScore], ['Q4', 13]);
  const kickoff = result.nextPlaySetups?.get('kickoff');
  assert.deepEqual(
    [kickoff?.period, kickoff?.clockSecondsRemaining, kickoff?.clockRunStopStatus, kickoff?.possessionTeamId],
    ['Q4', 900, 'stopped', away],
  );
  assert.deepEqual(result.allowedPlayTypes, new Set(['kickoff', 'onsideKick']));
});

test('halftime returns the Q3 Kickoff to the opening Kickoff’s kicker with both timeouts reset', () => {
  const result = rush({ period: 'Q2', clockSecondsRemaining: 4 }, 4);
  assertBoundary(result, ['halftime'], home);
  assert.deepEqual(result.endingClock, { period: 'Q2', clockSecondsRemaining: 0, clockRunStopStatus: 'expired' });
  // CLE received the opening Kickoff, so CLE kicks and NE receives in Q3.
  assert.deepEqual(result.resultingState, {
    ...base,
    possessionTeamId: away,
    down: null,
    yardsToDown: null,
    yardsToGoal: 35,
    homeTimeouts: 3,
    awayTimeouts: 3,
    period: 'Q3',
    clockSecondsRemaining: 900,
    clockRunStopStatus: 'stopped',
  });
  assert.deepEqual(result.allowedPlayTypes, new Set(['kickoff', 'onsideKick']));
  assert.equal(result.nextPlaySetups?.get('onsideKick')?.possessionTeamId, home);
});

test('a reloaded Rulebook derives the Q3 receiver from the recorded opening Kickoff and uses the Q3 length', () => {
  const opening = parsePlay({
    ...makePlayCase('kickoff', ['kickoff', 'touchback']).plays[0],
    playId: 1,
    possessionTeamId: away,
    relatedPlayerTeamId: home,
  });
  const reloaded = createRulebook({
    game: caseGame,
    openingKickoff: opening,
    periodSeconds: { Q3: 600 },
    toss: () => assert.fail('a reloaded Rulebook does not toss again'),
  });
  const { events } = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const result = reloaded.adjudicatePlay({
    initialState: { ...base, period: 'Q2', clockSecondsRemaining: 4 },
    events,
    lastUsedPlayId: 40,
    startingPlayType: 'rush',
    elapsedClockSeconds: 4,
    driveContext: drive,
  });
  assert.deepEqual(
    [result.resultingState.possessionTeamId, result.resultingState.period, result.resultingState.clockSecondsRemaining],
    [home, 'Q3', 600],
  );
});

test('a touchdown at Q2 0:00 keeps its Try in Q2 before halftime', () => {
  const result = rush({ period: 'Q2', yardsToGoal: 8, clockSecondsRemaining: 4 }, 4, ['snap', 'run', 'touchdown']);
  assert.equal(result.endingClock, undefined);
  assert.equal(
    result.events.some(event => event.eventName === 'halftime'),
    false,
  );
  assert.deepEqual([result.resultingState.period, result.resultingState.clockRunStopStatus], ['Q2', 'expired']);
  assert.deepEqual(result.allowedPlayTypes, new Set(['extraPoint', 'twoPointConversion']));
});

test('a tied Q4 ends regulation without End of Game and leaves the Game open with no next Play', () => {
  const result = rush({ period: 'Q4', homeScore: 7, clockSecondsRemaining: 6 }, 6);
  assertBoundary(result, ['endOfRegulation'], home);
  assert.equal(result.regulationEnd, 'tied');
  assert.equal(result.endingClock, undefined);
  assert.deepEqual(
    [
      result.resultingState.period,
      result.resultingState.clockSecondsRemaining,
      result.resultingState.clockRunStopStatus,
    ],
    ['Q4', 0, 'expired'],
  );
  assert.deepEqual(result.allowedPlayTypes, new Set());
  assert.equal(result.nextPlaySetups, undefined);
});

test('an untied Q4 ends regulation and the Game, with the boundary carrying the Team holding the ball', () => {
  // NE intercepts on the final Play; the boundary Events carry NE.
  const { events } = makePlayCase('interception', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]);
  const result = rulebook.adjudicatePlay({
    initialState: { ...base, period: 'Q4', clockSecondsRemaining: 7 },
    events,
    lastUsedPlayId: 40,
    startingPlayType: 'pass',
    elapsedClockSeconds: 7,
    driveContext: drive,
  });
  assertBoundary(result, ['endOfRegulation', 'endOfGame'], away);
  assert.equal(result.regulationEnd, 'complete');
  assert.deepEqual(result.allowedPlayTypes, new Set());
});

test('a final touchdown omits the Try when it cannot change the result, and keeps it when it can', () => {
  // Trailing 7–10, CLE scores to lead 13–10: the Try cannot change the result.
  const ahead = rush({ period: 'Q4', homeScore: 7, awayScore: 10, yardsToGoal: 8, clockSecondsRemaining: 3 }, 3, [
    'snap',
    'run',
    'touchdown',
  ]);
  assertBoundary(ahead, ['endOfRegulation', 'endOfGame'], home);
  assert.deepEqual([ahead.regulationEnd, ahead.resultingState.homeScore], ['complete', 13]);
  assert.deepEqual(ahead.allowedPlayTypes, new Set());

  // Trailing 7–21, CLE scores to trail 13–21: a deficit of three or more.
  const behind = rush({ period: 'Q4', homeScore: 7, awayScore: 21, yardsToGoal: 8, clockSecondsRemaining: 3 }, 3, [
    'snap',
    'run',
    'touchdown',
  ]);
  assert.equal(behind.regulationEnd, 'complete');

  // Trailing 7–14, CLE scores to trail 13–14: the Try stays in Q4 and decides the result.
  const close = rush({ period: 'Q4', homeScore: 7, awayScore: 14, yardsToGoal: 8, clockSecondsRemaining: 3 }, 3, [
    'snap',
    'run',
    'touchdown',
  ]);
  assert.equal(close.regulationEnd, undefined);
  assert.deepEqual(close.allowedPlayTypes, new Set(['extraPoint', 'twoPointConversion']));

  // The required Try then closes regulation: a good kick ties the Game, a miss completes it.
  const tryState = { ...close.nextPlaySetups?.get('extraPoint'), down: null, yardsToDown: null } as InitialState;
  for (const [outcome, names, end] of [
    ['extraPointGood', ['endOfRegulation'], 'tied'],
    ['extraPointMissed', ['endOfRegulation', 'endOfGame'], 'complete'],
  ] as const) {
    const { events } = makePlayCase('extraPoint', ['snap', 'extraPointKick', outcome]);
    const result = rulebook.adjudicatePlay({
      initialState: tryState,
      events,
      lastUsedPlayId: 41,
      startingPlayType: 'extraPoint',
      elapsedClockSeconds: 0,
      driveContext: { lastDriveNumber: 4, active: { possessionTeamId: home, lastPlayOrder: 4 } },
    });
    assertBoundary(result, names, home);
    assert.equal(result.regulationEnd, end);
    assert.equal(result.resultingState.period, 'Q4');
  }
});

test('a Play that crosses 2:00 in Q2 or Q4 finishes before the Two-Minute Warning stops the Clock', () => {
  for (const period of ['Q2', 'Q4'] as const) {
    const result = rush({ period, clockSecondsRemaining: 125 }, 8);
    assertBoundary(result, ['twoMinuteWarning'], home);
    // The Play keeps its adjudicated running Clock; the warning stops it for the next Play.
    assert.deepEqual([result.plays[0]?.playDurationSeconds, result.plays[0]?.clockRunStopAfterPlay], [8, 'running']);
    assert.deepEqual(
      [result.resultingState.clockSecondsRemaining, result.resultingState.clockRunStopStatus],
      [117, 'stopped'],
    );
    assert.deepEqual([result.resultingState.homeTimeouts, result.resultingState.awayTimeouts], [1, 2]);
  }
  // Reaching exactly 2:00 also triggers it.
  assertBoundary(rush({ period: 'Q4', clockSecondsRemaining: 126 }, 6), ['twoMinuteWarning'], home);
});

test('the Two-Minute Warning comes once per half, never in Q1 or Q3', () => {
  for (const [period, clock] of [
    ['Q1', 125],
    ['Q3', 125],
    ['Q2', 119],
    ['Q4', 120],
  ] as const) {
    const result = rush({ period, clockSecondsRemaining: clock }, 8);
    assert.equal(
      result.events.some(event => event.eventName === 'twoMinuteWarning'),
      false,
      `${period} ${clock}`,
    );
  }
});

test('a between-Play warning closes the preceding Play without changing its Duration or ending Clock', () => {
  // A Rush ends at 2:08 with the Clock running; the simulation reaches 2:00 before the next snap.
  const played = rush({ period: 'Q4', clockSecondsRemaining: 136 }, 8);
  const [play] = played.plays;
  assert.ok(play);
  assert.deepEqual([play.playDurationSeconds, play.clockRunStopAfterPlay], [8, 'running']);
  const warned = rulebook.twoMinuteWarning({
    state: { ...played.resultingState, clockSecondsRemaining: 120 },
    play,
    events: played.events,
  });
  assertBoundary(
    { ...played, events: warned.events, resultingState: warned.resultingState },
    ['twoMinuteWarning'],
    home,
  );
  assert.deepEqual(
    [warned.resultingState.clockSecondsRemaining, warned.resultingState.clockRunStopStatus],
    [120, 'stopped'],
  );
  assert.deepEqual([warned.resultingState.homeTimeouts, warned.resultingState.awayTimeouts], [1, 2]);

  assert.throws(
    () =>
      rulebook.twoMinuteWarning({
        state: { ...played.resultingState, period: 'Q3', clockSecondsRemaining: 120 },
        play,
        events: played.events,
      }),
    /Q2 or Q4 Clock running at 2:00/,
  );
  assert.throws(
    () => rulebook.twoMinuteWarning({ state: warned.resultingState, play, events: warned.events }),
    /Q2 or Q4 Clock running at 2:00/,
  );
});

test('record validation accepts only the agreed boundary suffix', () => {
  const result = rush({ period: 'Q4', clockSecondsRemaining: 6 }, 6);
  validate(result);
  const rows = result.events;
  const swap = (names: readonly string[]) => {
    const football = rows.slice(0, -2);
    const tail = rows.slice(-2);
    return [
      ...football,
      ...names.map((eventName, offset) =>
        parseEvent({ ...(tail[offset] ?? tail[0]), eventName, isPlayEnd: offset === names.length - 1 }),
      ),
    ];
  };
  const check = (events: readonly Event[]) =>
    checkEvents({ games: [caseGame], players: casePlayers, plays: result.plays, events });
  assert.throws(() => check(swap(['endOfGame', 'endOfRegulation'])), /Unexpected boundary Event order/);
  assert.throws(() => check(swap(['endOfPeriod', 'endOfGame'])), /Unexpected boundary Event order/);
  assert.throws(
    () =>
      check(
        rows.map((event, index) =>
          index === rows.length - 1 ? parseEvent({ ...event, possessionTeamId: away }) : event,
        ),
      ),
    /incorrect possession/,
  );
  assert.throws(
    () =>
      check([
        ...rows.slice(0, 1),
        parseEvent({ ...rows.at(-1), eventOrder: 2, isPlayEnd: false }),
        ...rows
          .slice(1, -1)
          .map((event, index, all) =>
            parseEvent({ ...event, eventOrder: event.eventOrder + 1, isPlayEnd: index === all.length - 1 }),
          ),
      ]),
    /Boundary Events must end their Play/,
  );
});
