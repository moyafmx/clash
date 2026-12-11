import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameState } from '../src/football-entities.ts';
import { parseGame, parseGameState, parsePlay } from '../src/football-entities.ts';
import { checkGameStates, checkPlays } from '../src/record-checks.ts';

const input = {
  leagueId: 'TEST',
  seasonId: 'TEST',
  gameId: 'gm0001',
  playId: 1,
  gameStateSequence: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
  possessionTeamId: 'CLE',
  homeScore: 0,
  awayScore: 7,
  homeTimeouts: 3,
  awayTimeouts: 0,
  down: 1,
  yardsToDown: 10,
  yardsToGoal: 75,
  period: 'Q1',
  clockSecondsRemaining: 900,
  clockRunStopStatus: 'stopped',
};
const finalInput = {
  ...input,
  playId: 999,
  gameStateSequence: 999,
  down: null,
  yardsToDown: null,
  clockSecondsRemaining: 0,
  clockRunStopStatus: 'expired',
};

test('parses self-contained initial and final Game States with all 18 fields', () => {
  assert.deepEqual(parseGameState(input), input);
  assert.deepEqual(parseGameState(finalInput), finalInput);
  assert.equal(Object.keys(parseGameState(input)).length, 18);
  for (const period of ['Q1', 'Q2', 'Q3', 'Q4', 'OT'])
    assert.equal(parseGameState({ ...input, period, homeTimeouts: period === 'OT' ? 2 : 3 }).period, period);
  for (const playId of [1, 998])
    assert.equal(parseGameState({ ...input, playId, gameStateSequence: playId }).playId, playId);
  for (const down of [1, 4]) assert.equal(parseGameState({ ...input, down }).down, down);
  for (const yardsToGoal of [0, 100])
    assert.equal(parseGameState({ ...input, down: null, yardsToDown: null, yardsToGoal }).yardsToGoal, yardsToGoal);
});
test('rejects invalid Game State fields and contradictory Clock, identity, and distance values', () => {
  for (const field of Object.keys(input))
    for (const value of [undefined, {}, true])
      assert.throws(() => parseGameState({ ...input, [field]: value }), TypeError);
  for (const field of [
    'playId',
    'gameStateSequence',
    'homeScore',
    'awayScore',
    'homeTimeouts',
    'awayTimeouts',
    'down',
    'yardsToDown',
    'yardsToGoal',
    'clockSecondsRemaining',
  ])
    for (const value of [-1, 1.5, NaN, Infinity, 2147483648, '1'])
      assert.throws(() => parseGameState({ ...input, [field]: value }), TypeError);
  for (const patch of [
    { playId: 0 },
    { playId: 1000 },
    { gameStateSequence: 2 },
    { homeTeamId: 'NE' },
    { possessionTeamId: 'KC' },
    { homeTimeouts: 4 },
    { awayTimeouts: 4 },
    { down: 0 },
    { down: 5 },
    { down: null },
    { yardsToDown: null },
    { yardsToDown: 0 },
    { yardsToDown: 76 },
    { yardsToGoal: 101 },
    { period: 'Q5' },
    { clockRunStopStatus: 'paused' },
    { clockRunStopStatus: 'expired' },
    { clockSecondsRemaining: 0 },
  ])
    assert.throws(() => parseGameState({ ...input, ...patch }), TypeError);
  for (const patch of [
    { clockSecondsRemaining: 1 },
    { clockRunStopStatus: 'stopped' },
    { down: 1 },
    { yardsToDown: 10 },
  ])
    assert.throws(() => parseGameState({ ...finalInput, ...patch }), TypeError);
  for (const bad of [null, [], 'state', {}]) assert.throws(() => parseGameState(bad), TypeError);
});

const game = parseGame({
  leagueId: 'TEST',
  scheduledGameId: 'gm0001',
  gameId: 'gm0001',
  seasonId: 'TEST',
  week: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
  periodSeconds: 900,
});
const play = parsePlay({
  leagueId: game.leagueId,
  seasonId: game.seasonId,
  possessionTeamId: 'CLE',
  mainPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
  yardGain: null,
  gameId: game.gameId,
  playId: 1,
  driveNumber: 1,
  playOrder: 1,
  playType: 'rush',
  playDurationSeconds: 6,
  clockRunStopAfterPlay: 'running',
});
function verify(states: readonly GameState[], overrides: Partial<Parameters<typeof checkGameStates>[0]> = {}) {
  checkGameStates({ game, plays: [play], states, isComplete: false, ...overrides });
}
test('checks Game, Play, Clock limits, completion, and final situation using supplied facts', () => {
  const initial = parseGameState(input);
  const final = parseGameState(finalInput);
  verify([initial]);
  verify([initial, final], {
    isComplete: true,
    finalSituation: { possessionTeamId: game.homeTeamId, yardsToGoal: 75 },
  });
  checkPlays({
    plays: [play],
    contexts: [{ initialState: initial, possessionTeamIdAfterPlay: game.homeTeamId, touchdownTeamId: null }],
  });
  verify([], { plays: [] });
  assert.throws(() => verify([initial, final]), /complete/i);
  assert.throws(() => verify([initial], { isComplete: true }), /final/i);
  assert.throws(() => verify([initial, initial]), /Duplicate/);
  assert.throws(() => verify([]), /Initial Game State/);
  assert.throws(() => verify([initial], { plays: [] }), /Play/);
  assert.throws(() => verify([initial], { game: parseGame({ ...game, gameId: 'gm0002' }) }), /Game/);
  assert.throws(() => verify([initial], { plays: [parsePlay({ ...play, gameId: 'gm0002' })] }), /Game/);
  assert.throws(() => verify([parseGameState({ ...input, homeTeamId: 'NE', awayTeamId: 'CLE' })]), /Team/);
  assert.throws(() => verify([initial], { game: parseGame({ ...game, periodSeconds: 899 }) }), /Clock/);
  for (const periodSeconds of [0, 899.5, Number.NaN, null, undefined])
    assert.throws(() => parseGame({ ...game, periodSeconds }), /Invalid Game/);
  assert.throws(
    () =>
      verify([initial, final], {
        isComplete: true,
        finalSituation: { possessionTeamId: game.awayTeamId, yardsToGoal: 75 },
      }),
    /final situation/i,
  );
  assert.throws(
    () =>
      verify([initial, final], {
        isComplete: true,
        finalSituation: { possessionTeamId: game.homeTeamId, yardsToGoal: 74 },
      }),
    /final situation/i,
  );
});
test('validates kickoff receiver and null down/distance for kickoff and conversion states', () => {
  const state = parseGameState({ ...input, down: null, yardsToDown: null });
  for (const playType of ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion']) {
    const special = parsePlay({
      ...play,
      playType,
      ...(['kickoff', 'onsideKick'].includes(playType) ? { driveNumber: null, playOrder: null } : {}),
    });
    const context = { plays: [special], kickoffReceivingTeamIds: new Map([[1, game.homeTeamId]]) };
    verify([state], context);
    assert.throws(() => verify([parseGameState(input)], context), /down/i);
  }
  const kickoff = parsePlay({ ...play, playType: 'kickoff', driveNumber: null, playOrder: null });
  assert.throws(() => verify([state], { plays: [kickoff] }), /receiving Team/i);
  assert.throws(
    () => verify([state], { plays: [kickoff], kickoffReceivingTeamIds: new Map([[1, game.awayTeamId]]) }),
    /receiving Team/i,
  );
});

test('Play and Initial Game State form a one-to-one relationship except the final marker', () => {
  const initial = parseGameState(input);
  const final = parseGameState(finalInput);
  verify([initial, final], { isComplete: true });
  assert.throws(() => verify([initial, initial]), /Duplicate Game State/);
  assert.throws(() => verify([initial], { plays: [play, play] }), /Duplicate Play/);
  assert.throws(() => verify([]), /Play has no Initial Game State/);
  assert.throws(() => verify([initial], { plays: [] }), /no matching Play/);
  // Equal row counts cannot conceal different Play identities.
  const wrongPlay = parseGameState({ ...input, playId: 2, gameStateSequence: 2 });
  assert.throws(() => verify([wrongPlay]), /no matching Play/);
  const otherGame = parseGameState({ ...input, gameId: 'gm0002' });
  assert.throws(() => verify([otherGame]), /another Game/);
  verify([final], { plays: [], isComplete: true });
  assert.throws(() => verify([initial, final, final], { isComplete: true }), /Duplicate Game State/);
});

test('only OT final states can retain positive stopped time, with null Down and distance', () => {
  const final = {
    ...finalInput,
    period: 'OT',
    homeTimeouts: 2,
    clockSecondsRemaining: 401,
    clockRunStopStatus: 'stopped',
  };
  assert.deepEqual(parseGameState(JSON.parse(JSON.stringify(final))), final);
  for (const patch of [
    { period: 'Q4' },
    { period: 'OT2' },
    { clockRunStopStatus: 'running' },
    { clockRunStopStatus: 'expired' },
    { down: 1, yardsToDown: 10 },
    { clockSecondsRemaining: 0 },
  ])
    assert.throws(() => parseGameState({ ...final, ...patch }), TypeError);
});
