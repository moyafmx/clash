import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Event, type Play, parseEvent } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { createRulebook, type RulebookResult } from '../src/rulebook.ts';
import { caseGame, casePlayers, documentedBranches, makePlayCase } from './support/play-cases.ts';

const rulebook = createRulebook({ game: caseGame, toss: () => 'home' });
const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
const opening = rulebook.openingSetup.initialState;
type InitialState = Parameters<typeof rulebook.adjudicatePlay>[0]['initialState'];

/** New Kickoffs record first touch immediately after the kick (Rulebook design). */
function withFirstTouch(events: readonly Event[], detail: 'landingZone' | null = 'landingZone'): Event[] {
  const [kick, ...rest] = events;
  const touch = parseEvent({
    ...kick,
    eventId: 300,
    eventName: 'kickFirstTouch',
    eventDetails: detail,
    eventYards: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    isPlayStart: false,
    isPlayEnd: false,
  });
  return [kick, touch, ...rest].map((event, index, all) =>
    parseEvent({ ...event, eventOrder: index + 1, isPlayStart: index === 0, isPlayEnd: index === all.length - 1 }),
  );
}

function validate(result: { plays: readonly Play[]; events: readonly Event[] }, start: number) {
  checkEvents({
    games: [caseGame],
    players: casePlayers,
    plays: result.plays,
    events: result.events,
    situations: [{ gameId: caseGame.gameId, playId: result.plays[0].playId, initialYardsToGoal: start }],
  });
}

const summary = (result: RulebookResult) => {
  const { possessionTeamId, down, yardsToDown, yardsToGoal, clockRunStopStatus, homeScore, awayScore } =
    result.resultingState;
  return { possessionTeamId, down, yardsToDown, yardsToGoal, clockRunStopStatus, homeScore, awayScore };
};
const firstAndTen = (possessionTeamId: string, yardsToGoal: number, homeScore = 0, awayScore = 0) => ({
  possessionTeamId,
  down: 1,
  yardsToDown: Math.min(10, yardsToGoal),
  yardsToGoal,
  clockRunStopStatus: 'stopped',
  homeScore,
  awayScore,
});

const assistVariants = (branch: readonly string[]) => {
  const tackle = branch.lastIndexOf('tackleInbounds');
  const pushed = branch.indexOf('playerOutbounds');
  const named = (b: readonly string[]) =>
    tackle >= 0 && !b.some(n => n.startsWith('fumbleRecovered') || n === 'onsideKickSuccessful');
  if (named(branch)) return [branch, [...branch.slice(0, tackle), 'tackleAssist', ...branch.slice(tackle)]];
  if (pushed >= 0) return [branch, [...branch.slice(0, pushed), 'playerOutbounds(T)', ...branch.slice(pushed + 1)]];
  return [branch];
};

// Kickoff: CLE receives at 35 Yards To Goal in Q2 with 10:00 left; the kick is fielded at the CLE 8.
const kickoffState = { ...opening, period: 'Q2', clockSecondsRemaining: 600 } as const;
function kickoff(branch: readonly string[], options: Parameters<typeof makePlayCase>[2] = {}, seconds = 6) {
  const fixture = makePlayCase('kickoff', branch, { ...options, eventYards: { 0: -57, ...options.eventYards } });
  const result = rulebook.adjudicatePlay({
    initialState: kickoffState,
    events: withFirstTouch(fixture.events),
    lastUsedPlayId: 30,
    startingPlayType: 'kickoff',
    elapsedClockSeconds: branch.includes('fairCatch') || branch.includes('touchback') ? 0 : seconds,
  });
  return { fixture, result };
}

test('Kickoff fair catches and returns end at the catch or return spot with the Clock stopped', () => {
  const expectations: Record<string, ReturnType<typeof firstAndTen> | 'touchdown'> = {
    fairCatch: firstAndTen(home, 92), // NFLRB 10-2-4: the catch spot, the CLE 8.
    tackleInbounds: firstAndTen(home, 72), // Fielded at the 8, returned 20.
    playerOutbounds: firstAndTen(home, 72),
    touchdown: 'touchdown',
  };
  for (const branch of documentedBranches('kickoff')
    .filter(b => !b.includes('touchback'))
    .flatMap(assistVariants)) {
    const end = branch.at(-1)?.replace('(T)', '') ?? '';
    const expected = expectations[end];
    const { fixture, result } = kickoff(branch, end === 'touchdown' ? { eventYards: { 1: 92 } } : {});
    assert.deepEqual(result.plays, [
      {
        ...fixture.plays[0],
        playId: 31,
        playDurationSeconds: end === 'fairCatch' ? 0 : 6,
        clockRunStopAfterPlay: 'stopped',
      },
    ]);
    if (expected === 'touchdown') {
      assert.deepEqual([result.resultingState.homeScore, result.resultingState.possessionTeamId], [6, home]);
      assert.deepEqual(result.allowedPlayTypes, new Set(['extraPoint', 'twoPointConversion', 'clock']));
    } else {
      assert.deepEqual(summary(result), expected, branch.join(' → '));
      assert.deepEqual(result.allowedPlayTypes, new Set(['rush', 'pass', 'punt', 'fieldGoal', 'clock']));
    }
    validate(result, 35);
  }
});

test('Kickoff touchbacks award the 20 or 35, and a safety kick from the 20 follows the same rule', () => {
  for (const [origin, detail, award] of [
    [35, 'landingZone', 80],
    [35, null, 65],
    [20, 'landingZone', 80],
    [20, null, 65],
    [50, null, 80],
  ] as const) {
    const fixture = makePlayCase('kickoff', ['kickoff', 'touchback']);
    const result = rulebook.adjudicatePlay({
      initialState: { ...kickoffState, yardsToGoal: origin },
      events: withFirstTouch(fixture.events, detail),
      lastUsedPlayId: 30,
      startingPlayType: 'kickoff',
      elapsedClockSeconds: 0,
    });
    assert.deepEqual(summary(result), firstAndTen(home, award));
    validate(result, origin);
  }
});

test('a Kickoff returner keeps an own recovery and loses a fumble into a continuation Fumble', () => {
  const kept = kickoff(['kickoff', 'kickoffReturn', 'fumble', 'fumbleRecovered', 'tackleInbounds']);
  assert.equal(kept.result.plays.length, 1);
  assert.equal(kept.result.plays[0]?.playType, 'kickoff');
  assert.deepEqual(summary(kept.result), firstAndTen(home, 72));
  validate(kept.result, 35);

  const lost = kickoff(
    ['kickoff', 'kickoffReturn', 'fumble', 'fumbleLost', 'possessionChange', 'fumbleReturn', 'tackleInbounds'],
    {},
    9,
  );
  assert.deepEqual(
    lost.result.plays.map(p => [
      p.playId,
      p.playType,
      p.possessionTeamId,
      p.mainPlayerId,
      p.relatedPlayerId,
      p.yardGain,
    ]),
    [
      [31, 'kickoff', home, 'pl1001', 'pl1103', null],
      [32, 'fumble', home, 'pl1001', 'pl1101', -20],
    ],
  );
  assert.deepEqual(
    lost.result.plays.map(p => [p.driveNumber, p.playDurationSeconds, p.clockRunStopAfterPlay]),
    [
      [null, 0, 'running'],
      [null, 9, 'stopped'],
    ],
  );
  // NE recovers at the CLE 28 and returns 20 to the CLE 8: first and goal.
  assert.deepEqual(summary(lost.result), firstAndTen(away, 8));
  validate(lost.result, 35);
});

test('new Kickoffs require first touch and an untimed fair catch, matching record rules', () => {
  const fixture = makePlayCase('kickoff', ['kickoff', 'fairCatch'], { eventYards: { 0: -57 } });
  const input = {
    initialState: kickoffState,
    lastUsedPlayId: 30,
    startingPlayType: 'kickoff',
    elapsedClockSeconds: 0,
  } as const;
  assert.throws(() => rulebook.adjudicatePlay({ ...input, events: fixture.events }), /kickFirstTouch/);
  checkEvents(fixture);
  assert.throws(
    () => rulebook.adjudicatePlay({ ...input, events: withFirstTouch(fixture.events), elapsedClockSeconds: 3 }),
    /fair catch does not start the Game Clock/,
  );
});

// Onside Kick: CLE kicks from its 35 (65 Yards To Goal) and the kick travels 12 yards.
test('Onside Kick recoveries keep or change possession at the recovery or return spot', () => {
  for (const branch of documentedBranches('onsideKick').flatMap(assistVariants)) {
    const end = branch.at(-1)?.replace('(T)', '');
    const touchdown = end === 'touchdown';
    const fixture = makePlayCase('onsideKick', branch, touchdown ? { eventYards: { 3: 47 } } : {});
    const result = rulebook.adjudicatePlay({
      initialState: { ...kickoffState, yardsToGoal: 65 },
      events: fixture.events,
      lastUsedPlayId: 30,
      startingPlayType: 'onsideKick',
      elapsedClockSeconds: 4,
    });
    assert.deepEqual(result.plays, [
      { ...fixture.plays[0], playId: 31, playDurationSeconds: 4, clockRunStopAfterPlay: 'stopped' },
    ]);
    if (branch.includes('onsideKickSuccessful')) assert.deepEqual(summary(result), firstAndTen(home, 53));
    else if (touchdown)
      assert.deepEqual([result.resultingState.awayScore, result.resultingState.possessionTeamId], [6, away]);
    else assert.deepEqual(summary(result), firstAndTen(away, 27)); // Recovered at the NE 47, returned 20.
    validate(result, 65);
  }
});

// Punt: CLE punts on fourth and 5 from its 40 (60 Yards To Goal); the punt travels 45 yards to the NE 15.
const puntState = { ...kickoffState, down: 4, yardsToDown: 5, yardsToGoal: 60, clockRunStopStatus: 'running' } as const;
const puntDrive = { lastDriveNumber: 4, active: { possessionTeamId: home, lastPlayOrder: 6 } };
function punt(
  branch: readonly string[],
  options: Parameters<typeof makePlayCase>[2] = {},
  state: InitialState = puntState,
) {
  const fixture = makePlayCase('punt', branch, options);
  const result = rulebook.adjudicatePlay({
    initialState: state,
    events: fixture.events,
    lastUsedPlayId: 30,
    startingPlayType: 'punt',
    elapsedClockSeconds: 7,
    driveContext: puntDrive,
  });
  return { fixture, result };
}

test('every Punt branch gives the receiving Team its award or return spot', () => {
  const awards: Record<string, number | 'touchdown'> = {
    tackleInbounds: 65,
    playerOutbounds: 65,
    touchdown: 'touchdown',
    fairCatch: 85,
    touchback: 80, // NFLRB 11-6: the receiving Team's 20.
    puntOutbounds: 85,
    puntDowned: 85,
    possessionChange: 25, // Blocked: the punter's spot 15 yards behind the line, at CLE 25.
  };
  for (const branch of documentedBranches('punt').flatMap(assistVariants)) {
    const end = branch.at(-1)?.replace('(T)', '') ?? '';
    const expected = branch.includes('fumbleRecovered(B)') ? 65 : awards[end];
    const { fixture, result } = punt(branch, end === 'touchdown' ? { eventYards: { 3: 85 } } : {});
    assert.deepEqual(result.plays, [
      {
        ...fixture.plays[0],
        playId: 31,
        driveNumber: 4,
        playOrder: 7,
        playDurationSeconds: 7,
        clockRunStopAfterPlay: 'stopped',
      },
    ]);
    if (expected === 'touchdown')
      assert.deepEqual([result.resultingState.awayScore, result.resultingState.possessionTeamId], [6, away]);
    else assert.deepEqual(summary(result), firstAndTen(away, expected), branch.join(' → '));
    validate(result, 60);
  }
});

test('a blocked Punt from deep in the kicking Team’s territory stops at its 1-yard line', () => {
  const { result } = punt(
    ['snap', 'punt', 'puntBlocked', 'possessionChange'],
    { eventYards: { 1: -9 } },
    {
      ...puntState,
      yardsToGoal: 90,
    },
  );
  assert.deepEqual(summary(result), firstAndTen(away, 1));
  validate(result, 90);
});

test('a punt returner’s lost fumble starts a continuation Fumble for the returning Team', () => {
  const { result } = punt([
    'snap',
    'punt',
    'possessionChange',
    'puntReturn',
    'fumble',
    'fumbleLost',
    'possessionChange',
    'fumbleReturn',
    'tackleInbounds',
  ]);
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber, p.yardGain, p.playDurationSeconds]),
    [
      ['punt', home, 4, null, 0],
      ['fumble', away, null, -20, 7],
    ],
  );
  // Fielded at the NE 15, returned to the NE 35, then CLE recovers and returns 20 to the NE 15.
  assert.deepEqual(summary(result), firstAndTen(home, 15));
  validate(result, 60);
});

// Field Goal: CLE attempts from the NE 30 on fourth and 5.
const fieldGoalState = { ...puntState, yardsToGoal: 30 } as const;
function fieldGoal(
  branch: readonly string[],
  options: Parameters<typeof makePlayCase>[2] = {},
  state: InitialState = fieldGoalState,
  seconds = 5,
) {
  const fixture = makePlayCase('fieldGoal', branch, options);
  const result = rulebook.adjudicatePlay({
    initialState: state,
    events: fixture.events,
    lastUsedPlayId: 30,
    startingPlayType: 'fieldGoal',
    elapsedClockSeconds: seconds,
    driveContext: puntDrive,
  });
  return { fixture, result };
}

test('a good Field Goal scores three from a 47-yard kick and the kicking Team free-kicks next', () => {
  const { fixture, result } = fieldGoal(['snap', 'fieldGoalKick', 'fieldGoalGood']);
  // NFLRB 11-4-1: kicked seven yards behind the line at the NE 37, plus the 10-yard end zone.
  assert.deepEqual(result.plays, [
    { ...fixture.plays[0], playId: 31, driveNumber: 4, playOrder: 7, yardGain: 47, playDurationSeconds: 5 },
  ]);
  assert.deepEqual([result.resultingState.homeScore, result.resultingState.down], [3, null]);
  assert.deepEqual(result.allowedPlayTypes, new Set(['kickoff', 'onsideKick', 'clock']));
  assert.equal(result.nextPlaySetups?.get('kickoff')?.possessionTeamId, away);
  validate(result, 30);
  // 11-4-2 Note 5: a successful Field Goal runs at most five seconds.
  assert.throws(() => fieldGoal(['snap', 'fieldGoalKick', 'fieldGoalGood'], {}, fieldGoalState, 6), /five seconds/);
});

test('the recorded eight-yard hold determines Field Goal distance and possession', () => {
  const options = { eventYards: { 1: -8 } };
  const good = fieldGoal(['snap', 'fieldGoalKick', 'fieldGoalGood'], options);
  assert.equal(good.result.plays[0]?.yardGain, 48);
  for (const ending of [['fieldGoalMissed'], ['fieldGoalBlocked', 'possessionChange']]) {
    const { result } = fieldGoal(['snap', 'fieldGoalKick', ...ending], options);
    assert.deepEqual(summary(result), firstAndTen(away, 62));
    validate(result, 30);
  }
});

test('an unreturned miss gives the opponent the kick spot or its 20, whichever is farther out', () => {
  // From the NE 30, the kick spot is the NE 37; from the NE 10, the kick spot (17) is inside the 20.
  for (const [start, award] of [
    [30, 63],
    [10, 80],
    [13, 80],
    [14, 79],
  ] as const) {
    const { result } = fieldGoal(
      ['snap', 'fieldGoalKick', 'fieldGoalMissed'],
      {},
      { ...fieldGoalState, yardsToGoal: start, yardsToDown: Math.min(5, start) },
    );
    assert.deepEqual(summary(result), firstAndTen(away, award));
    validate(result, start);
  }
});

test('a blocked Field Goal goes to the opponent at the holder’s spot, never behind the kicking Team’s 1', () => {
  const { fixture, result } = fieldGoal(['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange']);
  assert.equal(result.plays[0]?.relatedPlayerId, fixture.plays[0]?.relatedPlayerId);
  assert.deepEqual(summary(result), firstAndTen(away, 63));
  validate(result, 30);
  const deep = fieldGoal(
    ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'],
    { eventYards: { 1: -4 } },
    { ...fieldGoalState, yardsToGoal: 95 },
  );
  assert.deepEqual(summary(deep.result), firstAndTen(away, 1));
  validate(deep.result, 95);
});

test('missed Field Goal returns start at the receiving Team’s goal line', () => {
  const missed = ['snap', 'fieldGoalKick', 'fieldGoalMissed', 'possessionChange', 'fieldGoalReturn'];
  for (const [branch, expected] of [
    [[...missed, 'tackleInbounds'], 80],
    [[...missed, 'tackleAssist', 'tackleInbounds'], 80],
    [[...missed, 'playerOutbounds'], 80],
    [[...missed, 'playerOutbounds(T)'], 80],
    [[...missed, 'fumble', 'fumbleRecovered(B)', 'tackleInbounds'], 80],
  ] as const) {
    const { result } = fieldGoal(branch, {}, fieldGoalState, 9);
    assert.equal(result.plays[0]?.yardGain, null);
    assert.deepEqual(summary(result), firstAndTen(away, expected), branch.join(' → '));
    validate(result, 30);
  }
  const touchdown = fieldGoal([...missed, 'touchdown'], { eventYards: { 4: 100 } }, fieldGoalState, 12);
  assert.deepEqual(
    [touchdown.result.resultingState.awayScore, touchdown.result.resultingState.possessionTeamId],
    [6, away],
  );
  validate(touchdown.result, 30);

  const lost = fieldGoal(
    [...missed, 'fumble', 'fumbleLost', 'possessionChange', 'fumbleReturn', 'tackleInbounds'],
    { eventYards: { 8: 5 } },
    fieldGoalState,
    10,
  );
  assert.deepEqual(
    lost.result.plays.map(p => [p.playType, p.possessionTeamId, p.yardGain, p.playDurationSeconds]),
    [
      ['fieldGoal', home, null, 0],
      ['fumble', away, -5, 10],
    ],
  );
  // NE returns from its goal line to its 20; CLE recovers and returns 5 to the NE 15.
  assert.deepEqual(summary(lost.result), firstAndTen(home, 15));
  validate(lost.result, 30);
});

test('new and stored Punts reject a touchback distance short of the goal line for the same reason', () => {
  const fixture = makePlayCase('punt', ['snap', 'punt', 'possessionChange', 'touchback'], { eventYards: { 1: 50 } });
  const fault = /Punt touchback distance must end at the goal line/;
  assert.throws(() => punt(['snap', 'punt', 'possessionChange', 'touchback'], { eventYards: { 1: 50 } }), fault);
  assert.throws(
    () =>
      checkEvents({
        ...fixture,
        situations: [{ gameId: caseGame.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 60 }],
      }),
    fault,
  );
});

test('new and stored blocked Field Goals reject a block spot other than the holder’s for the same reason', () => {
  const branch = ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'];
  const fixture = makePlayCase('fieldGoal', branch, { eventYards: { 1: -5 } });
  const fault = /Blocked fieldGoal must end 7 or 8 yards behind the line/;
  assert.throws(() => fieldGoal(branch, { eventYards: { 1: -5 } }), fault);
  assert.throws(
    () =>
      checkEvents({
        ...fixture,
        situations: [{ gameId: caseGame.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 30 }],
      }),
    fault,
  );
});

test('new and stored Punts reject a snap to someone other than the punter for the same reason', () => {
  const fixture = makePlayCase('punt', ['snap', 'punt', 'possessionChange', 'fairCatch']);
  const events = fixture.events.map(event =>
    event.eventName === 'snap' ? parseEvent({ ...event, mainPlayerId: 'pl1000' }) : event,
  );
  const fault = /Punter must receive the Snap/;
  assert.throws(
    () =>
      rulebook.adjudicatePlay({
        initialState: puntState,
        events,
        lastUsedPlayId: 30,
        startingPlayType: 'punt',
        elapsedClockSeconds: 7,
        driveContext: puntDrive,
      }),
    fault,
  );
  assert.throws(() => checkEvents({ ...fixture, events }), fault);
});

test('every catalogue Field Goal branch adjudicates through the Rulebook and validates as recorded', () => {
  for (const branch of documentedBranches('fieldGoal')) {
    const { result } = fieldGoal(branch);
    assert.equal(result.plays[0]?.playType, 'fieldGoal', branch.join(' → '));
    validate(result, 30);
  }
});
