import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parseGameState, parsePlay } from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { checkEvents } from '../src/record-checks.ts';
import { buildPenaltyGameFixture, buildTurnoverSplitFixture, fixtureSidelineStats } from './support/game-fixtures.ts';
import { makePlayCase } from './support/play-cases.ts';

test('split return fumble keeps its copied state, effective possession, net movement, and Clock', () => {
  const f = buildTurnoverSplitFixture();
  checkGameRecords(f);
  assert.deepEqual(
    f.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber, p.yardGain]),
    [
      ['interception', 'CLE', 1, -5],
      ['fumble', 'NE', null, -7],
    ],
  );
  assert.equal(f.states[1].possessionTeamId, 'CLE');
  assert.equal(f.events.find(e => e.playId === 2)?.possessionTeamId, 'NE');
  assert.equal(f.states.at(-1)?.clockSecondsRemaining, 0);
  for (const field of ['possessionTeamId', 'clockSecondsRemaining', 'yardsToGoal', 'homeScore'] as const) {
    assert.throws(
      () =>
        checkGameRecords({
          ...f,
          states: f.states.map(s =>
            s.playId === 2
              ? parseGameState({
                  ...s,
                  [field]:
                    field === 'possessionTeamId'
                      ? 'NE'
                      : field === 'clockSecondsRemaining'
                        ? 7
                        : field === 'yardsToGoal'
                          ? 69
                          : 1,
                })
              : s,
          ),
        }),
      /copied/,
    );
  }
  assert.throws(
    () =>
      checkGameRecords({
        ...f,
        plays: f.plays.map(p => (p.playId === 2 ? parsePlay({ ...p, playDurationSeconds: 4 }) : p)),
      }),
    /Clock/,
  );
});

test('cancelled touchdown never creates a conversion requirement or scoring outcome', () => {
  const f = buildPenaltyGameFixture({ cancelTouchdown: true });
  checkGameRecords(f);
  assert.equal(checkEvents({ ...f, games: [f.game] })[0].touchdownTeamId, null);
  assert.ok(f.events.some(e => e.eventName === 'touchdown' && !e.isRecorded));
  assert.throws(
    () =>
      checkGameRecords({
        ...f,
        states: f.states.map(s => (s.playId === 999 ? parseGameState({ ...s, homeScore: 6 }) : s)),
      }),
    /Cancelled scoring/,
  );
});

test('Interception and original lost Fumble retain action Events and turnover participant summaries', () => {
  for (const fixture of [
    makePlayCase('pass', [
      'snap',
      'dropback',
      'interception',
      'possessionChange',
      'interceptionReturn',
      'tackleInbounds',
    ]),
    makePlayCase('rush', [
      'snap',
      'handoff',
      'run',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'tackleInbounds',
    ]),
    makePlayCase('pass', [
      'snap',
      'dropback',
      'passComplete',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'tackleInbounds',
    ]),
  ]) {
    checkEvents(fixture);
    const p = fixture.plays[0];
    assert.ok(p.playType === 'interception' || p.playType === 'fumble');
    if (p.playType === 'fumble') assert.equal(p.mainPlayerId, 'pl1001');
    assert.throws(
      () =>
        checkEvents({
          ...fixture,
          plays: [parsePlay({ ...p, playType: fixture.events.some(e => e.eventName === 'run') ? 'rush' : 'pass' })],
        }),
      /Recorded Play Type/,
    );
  }
});

test('continuation return Plays do not allocate a Drive before the next offensive series', () => {
  const f = buildTurnoverSplitFixture();
  const next = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const plays = [
    ...f.plays.map(p => parsePlay({ ...p, playDurationSeconds: 0, clockRunStopAfterPlay: 'stopped' })),
    parsePlay({ ...next.plays[0], playId: 3, driveNumber: 2, playOrder: 1 }),
  ];
  const events = [...f.events, ...next.events.map(e => parseEvent({ ...e, playId: 3 }))];
  const initial = parseGameState({ ...f.states[0], clockSecondsRemaining: 30 });
  const states = [
    initial,
    parseGameState({ ...initial, playId: 2, gameStateSequence: 2 }),
    parseGameState({ ...initial, playId: 3, gameStateSequence: 3, yardsToGoal: 68 }),
  ];
  const input = {
    ...f,
    plays,
    events,
    sidelineStats: fixtureSidelineStats({ ...f, plays, events, states }),
    states,
    isComplete: false,
    outcomes: undefined,
    finalSituation: undefined,
  };
  checkGameRecords(input);
  assert.throws(
    () =>
      checkGameRecords({ ...input, plays: plays.map(p => (p.playId === 3 ? parsePlay({ ...p, driveNumber: 3 }) : p)) }),
    /drive/,
  );
});

test('unblocked missed Field Goal returns retain own recovery and split lost fumbles', () => {
  const own = makePlayCase('fieldGoal', [
    'snap',
    'fieldGoalKick',
    'fieldGoalMissed',
    'possessionChange',
    'fieldGoalReturn',
    'fumble',
    'fumbleRecovered',
    'tackleInbounds',
  ]);
  checkEvents(own);
  const split = buildTurnoverSplitFixture({ firstType: 'fieldGoal' });
  checkGameRecords(split);
  assert.deepEqual(
    split.plays.map(p => p.playType),
    ['fieldGoal', 'fumble'],
  );
  assert.equal(split.events.find(e => e.eventName === 'fieldGoalReturn')?.possessionTeamId, 'NE');
});
