import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Play, PlayContext } from '../src/model.ts';
import { checkPlays, parseGame, parsePlay } from '../src/model.ts';

const input = {
  possessionTeamId: 'CLE',
  mainPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
  yardGain: null,
  gameId: 'gm0001',
  playId: 1,
  driveNumber: 1,
  playOrder: 1,
  playType: 'rush',
  playDurationSeconds: 0,
  clockRunStopAfterPlay: 'stopped',
};

test('parses all Play fields and rejects invalid values', () => {
  assert.deepEqual(parsePlay(input), input);
  for (const playType of [
    'kickoff',
    'pass',
    'rush',
    'punt',
    'fieldGoal',
    'extraPoint',
    'twoPointConversion',
    'onsideKick',
  ])
    assert.equal(
      parsePlay({
        ...input,
        playType,
        ...(['kickoff', 'onsideKick'].includes(playType) ? { driveNumber: null, playOrder: null } : {}),
      }).playType,
      playType,
    );
  for (const clockRunStopAfterPlay of ['running', 'stopped', 'expired'])
    assert.equal(parsePlay({ ...input, clockRunStopAfterPlay }).clockRunStopAfterPlay, clockRunStopAfterPlay);
  assert.equal(parsePlay({ ...input, playId: 998 }).playId, 998);
  for (const field of ['playId', 'driveNumber', 'playOrder', 'playDurationSeconds'])
    for (const value of [null, undefined, '1', 1.5, NaN, Infinity, -1, 2147483648])
      assert.throws(() => parsePlay({ ...input, [field]: value }), TypeError);
  for (const bad of [
    null,
    [],
    {},
    { ...input, gameId: 'gm0000' },
    { ...input, playId: 999 },
    { ...input, playId: 0 },
    { ...input, driveNumber: 0 },
    { ...input, playOrder: 0 },
    { ...input, playType: 'run' },
    { ...input, clockRunStopAfterPlay: 'paused' },
  ])
    assert.throws(() => parsePlay(bad), TypeError);
});

const game = parseGame({ gameId: 'gm0001', seasonId: 'TEST', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' });
const plays = [
  [1, null, null, 'kickoff'],
  [2, 1, 1, 'rush'],
  [3, 1, 2, 'extraPoint'],
  [4, null, null, 'kickoff'],
  [5, 2, 1, 'pass'],
  [6, 3, 1, 'rush'],
].map(([playId, driveNumber, playOrder, playType]) =>
  parsePlay({
    ...input,
    playId,
    driveNumber,
    playOrder,
    playType,
    possessionTeamId: [4, 5].includes(Number(playId)) ? 'NE' : 'CLE',
  }),
);
function contextsFor(values: readonly Play[]): PlayContext[] {
  return values.map(play => {
    const team = [4, 5].includes(play.playId) ? game.awayTeamId : game.homeTeamId;
    return {
      initialState: {
        gameId: play.gameId,
        playId: play.playId,
        gameStateSequence: play.playId,
        possessionTeamId: team,
        clockSecondsRemaining: 30,
      },
      possessionTeamIdAfterPlay: play.playId === 5 ? game.homeTeamId : team,
      touchdownTeamId: play.playId === 2 ? play.possessionTeamId : null,
    };
  });
}
test('validates a complete Play sequence against initial states and outcome facts', () => {
  checkPlays({ plays, contexts: contextsFor(plays) });
  checkPlays({ plays: [...plays].reverse(), contexts: contextsFor(plays) });
  checkPlays({ plays: [], contexts: [] });
  const final = contextsFor([plays[0]])[0];
  final.initialState.playId = 999;
  final.initialState.gameStateSequence = 999;
  final.initialState.clockSecondsRemaining = 0;
  checkPlays({ plays: [], contexts: [final] });
  const expired = parsePlay({ ...input, playDurationSeconds: 30, clockRunStopAfterPlay: 'expired' });
  checkPlays({ plays: [expired], contexts: contextsFor([expired]) });
  const wrongClock = [parsePlay({ ...input, playDurationSeconds: 31 })];
  assert.throws(() => checkPlays({ plays: wrongClock, contexts: contextsFor(wrongClock) }), /Clock/);
  for (const bad of [
    [parsePlay({ ...input, playDurationSeconds: 30 })],
    [parsePlay({ ...input, clockRunStopAfterPlay: 'expired' })],
  ])
    assert.throws(() => checkPlays({ plays: bad, contexts: contextsFor(bad) }), /Clock/);
});
test('rejects missing states, gaps, conflicting drive ownership, and invalid boundaries', () => {
  assert.throws(() => checkPlays({ plays, contexts: [] }), /Initial Game State/);
  assert.throws(() => checkPlays({ plays: [], contexts: contextsFor([plays[0]]) }), /Play reference/);
  const wrongGame = contextsFor(plays);
  wrongGame[0].initialState.gameId = parseGame({ ...game, gameId: 'gm0002' }).gameId;
  assert.throws(() => checkPlays({ plays, contexts: wrongGame }), /Initial Game State/);
  const badSequence = contextsFor(plays);
  badSequence[0].initialState.gameStateSequence = 2;
  assert.throws(() => checkPlays({ plays, contexts: badSequence }), /sequence/);
  const duplicateContext = contextsFor(plays);
  assert.throws(() => checkPlays({ plays, contexts: [...duplicateContext, duplicateContext[0]] }), /Duplicate/);
  for (const patch of [{ playId: 7 }, { driveNumber: 2 }, { playOrder: 2 }, { playType: 'extraPoint' }]) {
    const bad = [parsePlay({ ...input, ...patch })];
    assert.throws(() => checkPlays({ plays: bad, contexts: contextsFor(bad) }));
  }
  const noTouchdown = contextsFor(plays);
  noTouchdown[1].touchdownTeamId = null;
  assert.throws(() => checkPlays({ plays, contexts: noTouchdown }), /conversion/i);
  const mixed = contextsFor(plays);
  mixed[1].initialState.possessionTeamId = game.awayTeamId;
  assert.throws(() => checkPlays({ plays, contexts: mixed }), /possession/i);
  const turnoverWrongGroup = plays.map(p => (p.playId === 6 ? parsePlay({ ...p, driveNumber: 2, playOrder: 3 }) : p));
  assert.throws(() => checkPlays({ plays: turnoverWrongGroup, contexts: contextsFor(turnoverWrongGroup) }), /drive/i);
  assert.throws(() => parsePlay({ ...plays[3], driveNumber: 1, playOrder: 4 }), /Drive/i);
  const conversionWrongGroup = plays.map(p => (p.playId === 3 ? parsePlay({ ...p, driveNumber: 2, playOrder: 1 }) : p));
  assert.throws(
    () => checkPlays({ plays: conversionWrongGroup, contexts: contextsFor(conversionWrongGroup) }),
    /drive/i,
  );
  assert.throws(() => checkPlays({ plays: [plays[0], plays[0]], contexts: contextsFor([plays[0]]) }), /number/i);
});
