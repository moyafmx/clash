import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Play } from '../src/football-entities.ts';
import { parseGame, parsePlay } from '../src/football-entities.ts';
import { checkPlays, type PlayContext } from '../src/record-checks.ts';

const input = {
  leagueId: 'TEST',
  seasonId: 'TEST',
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
        period: 'Q1' as const,
        clockRunStopStatus: 'stopped' as const,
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

test('zero-clock conversion context preserves offensive, defensive, and transition Drive grouping', () => {
  for (const kind of ['offensive', 'defensive', 'transition']) {
    const scoringTeam = kind === 'defensive' ? game.awayTeamId : game.homeTeamId;
    const touchdown = parsePlay({
      ...input,
      playType: kind === 'transition' ? 'kickoff' : 'rush',
      driveNumber: kind === 'transition' ? null : 1,
      playOrder: kind === 'transition' ? null : 1,
      playDurationSeconds: 30,
      clockRunStopAfterPlay: 'expired',
    });
    const conversion = parsePlay({
      ...input,
      playId: 2,
      playType: 'extraPoint',
      possessionTeamId: scoringTeam,
      driveNumber: kind === 'offensive' ? 1 : null,
      playOrder: kind === 'offensive' ? 2 : null,
      playDurationSeconds: 0,
      clockRunStopAfterPlay: 'expired',
    });
    const contexts: PlayContext[] = [
      {
        initialState: {
          gameId: game.gameId,
          playId: touchdown.playId,
          gameStateSequence: 1,
          possessionTeamId: game.homeTeamId,
          clockSecondsRemaining: 30,
          clockRunStopStatus: 'stopped',
          period: 'Q1',
        },
        possessionTeamIdAfterPlay: scoringTeam,
        touchdownTeamId: scoringTeam,
      },
      {
        initialState: {
          gameId: game.gameId,
          playId: conversion.playId,
          gameStateSequence: 2,
          possessionTeamId: scoringTeam,
          clockSecondsRemaining: 0,
          clockRunStopStatus: 'expired',
          period: 'Q1',
        },
        possessionTeamIdAfterPlay: scoringTeam,
        touchdownTeamId: null,
      },
    ];
    checkPlays({ plays: [touchdown, conversion], contexts });
    assert.throws(
      () =>
        checkPlays({
          plays: [touchdown, conversion],
          contexts: contexts.map((c, i) => (i === 0 ? { ...c, touchdownTeamId: null } : c)),
        }),
      /touchdown/,
    );
    assert.throws(() => checkPlays({ plays: [conversion], contexts: contexts.slice(1) }));
  }
});

test('continued play after an expiring touchdown requires its conversion before the next Period', () => {
  const touchdown = parsePlay({ ...input, playDurationSeconds: 30, clockRunStopAfterPlay: 'expired' });
  const kickoff = parsePlay({ ...input, playId: 2, playType: 'kickoff', driveNumber: null, playOrder: null });
  const contexts: PlayContext[] = [
    {
      initialState: {
        gameId: game.gameId,
        playId: touchdown.playId,
        gameStateSequence: 1,
        possessionTeamId: game.homeTeamId,
        clockSecondsRemaining: 30,
        clockRunStopStatus: 'stopped',
        period: 'Q1',
      },
      possessionTeamIdAfterPlay: game.homeTeamId,
      touchdownTeamId: game.homeTeamId,
    },
    {
      initialState: {
        gameId: game.gameId,
        playId: kickoff.playId,
        gameStateSequence: 2,
        possessionTeamId: game.homeTeamId,
        clockSecondsRemaining: 900,
        clockRunStopStatus: 'stopped',
        period: 'Q2',
      },
      possessionTeamIdAfterPlay: game.homeTeamId,
      touchdownTeamId: null,
    },
  ];
  assert.throws(() => checkPlays({ plays: [touchdown, kickoff], contexts }), /conversion/i);
  checkPlays({ plays: [touchdown], contexts: contexts.slice(0, 1) });
});
