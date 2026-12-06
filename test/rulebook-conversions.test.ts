import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { createRulebook } from '../src/rulebook.ts';
import { caseGame, casePlayers, documentedBranches, makePlayCase } from './support/play-cases.ts';

const rulebook = createRulebook({ game: caseGame, toss: () => 'home' });
const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;

/** CLE has just scored a touchdown on its third Drive, leading 6–0 with 5:00 left in Q2. */
const afterTouchdown = {
  ...rulebook.openingSetup.initialState,
  possessionTeamId: home,
  homeScore: 6,
  period: 'Q2',
  clockSecondsRemaining: 300,
} as const;
const touchdownDrive = { lastDriveNumber: 3, active: { possessionTeamId: home, lastPlayOrder: 7 } };

function tryInput(type: 'extraPoint' | 'twoPointConversion', branch: readonly string[]) {
  const fixture = makePlayCase(type, branch);
  return {
    fixture,
    input: {
      initialState: { ...afterTouchdown, yardsToGoal: type === 'extraPoint' ? 15 : 2 },
      events: fixture.events,
      lastUsedPlayId: 40,
      startingPlayType: type,
      elapsedClockSeconds: 0,
      driveContext: touchdownDrive,
    },
  };
}

// NFLRB 11-3-2: a successful extra point scores one point, a successful two-point conversion scores two.
const expectedPoints = (branch: readonly string[]) =>
  branch.includes('extraPointGood') ? 1 : branch.includes('twoPointConversionGood') ? 2 : 0;

const tackleVariants = (branch: readonly string[]) => {
  const tackle = branch.indexOf('tackleInbounds');
  const pushed = branch.indexOf('playerOutbounds');
  if (tackle >= 0) return [branch, [...branch.slice(0, tackle), 'tackleAssist', ...branch.slice(tackle)]];
  if (pushed >= 0)
    return [
      branch,
      [...branch.slice(0, pushed), 'playerOutbounds(T)', ...branch.slice(pushed + 1)],
      [...branch.slice(0, pushed), 'tackleAssist', 'playerOutbounds(T)', ...branch.slice(pushed + 1)],
    ];
  return [branch];
};

for (const type of ['extraPoint', 'twoPointConversion'] as const) {
  for (const branch of documentedBranches(type).flatMap(tackleVariants)) {
    test(`Rulebook adjudicates ${type}: ${branch.join(' → ')}`, () => {
      const { fixture, input } = tryInput(type, branch);
      const result = rulebook.adjudicatePlay(input);
      assert.deepEqual(result.plays, [
        {
          ...fixture.plays[0],
          playId: 41,
          driveNumber: 3,
          playOrder: 8,
          playDurationSeconds: 0,
          clockRunStopAfterPlay: 'stopped',
        },
      ]);
      assert.deepEqual(
        result.events,
        fixture.events.map(event => ({ ...event, playId: 41 })),
      );
      const points = expectedPoints(branch);
      assert.deepEqual(
        { ...result.resultingState, homeScore: result.resultingState.homeScore },
        { ...input.initialState, homeScore: 6 + points },
      );
      // NFLRB 6-1-1 and 6-1-6: the scoring Team kicks off from its 35 or declares an onside kick.
      assert.deepEqual(result.allowedPlayTypes, new Set(['kickoff', 'onsideKick', 'clock']));
      const kickoff = result.nextPlaySetups?.get('kickoff');
      const onside = result.nextPlaySetups?.get('onsideKick');
      assert.deepEqual(
        [kickoff?.possessionTeamId, kickoff?.yardsToGoal, kickoff?.down, kickoff?.clockRunStopStatus],
        [away, 35, null, 'stopped'],
      );
      assert.deepEqual([onside?.possessionTeamId, onside?.yardsToGoal], [home, 65]);
      assert.deepEqual([kickoff?.homeScore, kickoff?.awayScore, kickoff?.clockSecondsRemaining], [6 + points, 0, 300]);
      checkEvents({
        games: [caseGame],
        players: casePlayers,
        plays: result.plays,
        events: result.events,
        situations: [
          {
            gameId: caseGame.gameId,
            playId: result.plays[0].playId,
            initialYardsToGoal: input.initialState.yardsToGoal,
          },
        ],
      });
    });
  }
}

test('a failed conversion interception keeps the scoring Team as the next kicker', () => {
  const { input } = tryInput('twoPointConversion', ['snap', 'dropback', 'interception', 'twoPointConversionFailed']);
  const result = rulebook.adjudicatePlay(input);
  assert.equal(result.plays[0]?.playType, 'twoPointConversion');
  assert.equal(result.plays[0]?.relatedPlayerTeamId, away);
  assert.equal(result.resultingState.possessionTeamId, home);
  assert.deepEqual([result.resultingState.homeScore, result.resultingState.awayScore], [6, 0]);
  assert.equal(result.nextPlaySetups?.get('kickoff')?.possessionTeamId, away);
});

test('a Conversion after another Team’s Drive or a Transition Play is itself a Transition Play', () => {
  for (const driveContext of [
    { lastDriveNumber: 3 },
    { lastDriveNumber: 3, active: { possessionTeamId: away, lastPlayOrder: 4 } },
  ]) {
    const { input } = tryInput('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']);
    const [play] = rulebook.adjudicatePlay({ ...input, driveContext }).plays;
    assert.deepEqual([play?.driveNumber, play?.playOrder], [null, null]);
  }
});

test('a Conversion after a touchdown that expired the Period stays untimed at 0:00, then closes the half', () => {
  const { input } = tryInput('twoPointConversion', ['snap', 'run', 'twoPointConversionGood']);
  const result = rulebook.adjudicatePlay({
    ...input,
    initialState: { ...input.initialState, clockSecondsRemaining: 0, clockRunStopStatus: 'expired' },
  });
  assert.equal(result.plays[0]?.playDurationSeconds, 0);
  assert.equal(result.plays[0]?.clockRunStopAfterPlay, 'expired');
  assert.deepEqual(result.endingClock, { period: 'Q2', clockSecondsRemaining: 0, clockRunStopStatus: 'expired' });
  assert.equal(result.events.at(-1)?.eventName, 'halftime');
  assert.equal(result.resultingState.homeScore, 8);
  assert.deepEqual(
    [
      result.resultingState.period,
      result.resultingState.clockSecondsRemaining,
      result.resultingState.clockRunStopStatus,
    ],
    ['Q3', 900, 'stopped'],
  );
});

test('a Conversion rejects elapsed time and a running Clock', () => {
  const { input } = tryInput('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']);
  assert.throws(() => rulebook.adjudicatePlay({ ...input, elapsedClockSeconds: 3 }), /untimed/);
  assert.throws(
    () => rulebook.adjudicatePlay({ ...input, initialState: { ...input.initialState, clockRunStopStatus: 'running' } }),
    /stopped Clock/,
  );
  assert.throws(
    () => rulebook.adjudicatePlay({ ...input, initialState: { ...input.initialState, down: 1, yardsToDown: 10 } }),
    /Invalid Initial Game State for an extra point or two-point conversion/,
  );
});

test('new and stored conversions reject a success short of the goal line for the same reason', () => {
  const { fixture, input } = tryInput('twoPointConversion', ['snap', 'run', 'twoPointConversionGood']);
  const fault = /must reach the goal line/;
  assert.throws(
    () => rulebook.adjudicatePlay({ ...input, initialState: { ...input.initialState, yardsToGoal: 3 } }),
    fault,
  );
  assert.throws(
    () =>
      checkEvents({
        ...fixture,
        situations: [{ gameId: caseGame.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 3 }],
      }),
    fault,
  );
});

test('new and stored conversions reject a stop beyond the goal line for the same reason', () => {
  const { fixture, input } = tryInput('twoPointConversion', [
    'snap',
    'run',
    'tackleInbounds',
    'twoPointConversionFailed',
  ]);
  const events = fixture.events.map(event =>
    event.eventName === 'run' ? parseEvent({ ...event, eventYards: 2 }) : event,
  );
  const fault = /must end short of the goal line/;
  assert.throws(() => rulebook.adjudicatePlay({ ...input, events }), fault);
  assert.throws(
    () =>
      checkEvents({
        ...fixture,
        events,
        situations: [{ gameId: caseGame.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 2 }],
      }),
    fault,
  );
});

test('new and stored Extra Points reject a result by someone other than the kicker for the same reason', () => {
  const { fixture, input } = tryInput('extraPoint', ['snap', 'extraPointKick', 'extraPointMissed']);
  const holder = fixture.events[0]?.mainPlayerId ?? null;
  const events = fixture.events.map(event =>
    event.eventName === 'extraPointMissed' ? parseEvent({ ...event, mainPlayerId: holder }) : event,
  );
  const fault = /Extra Point result by the kicker/;
  assert.throws(() => rulebook.adjudicatePlay({ ...input, events }), fault);
  assert.throws(() => checkEvents({ ...fixture, events }), fault);
});

test('new and stored conversions reject a fumble for the same reason', () => {
  const { fixture, input } = tryInput('twoPointConversion', [
    'snap',
    'run',
    'fumble',
    'fumbleRecovered',
    'tackleInbounds',
    'twoPointConversionFailed',
  ]);
  const fault = /cannot record a fumble/;
  assert.throws(() => rulebook.adjudicatePlay(input), fault);
  assert.throws(() => checkEvents(fixture), fault);
});
