import assert from 'node:assert/strict';
import type { Event, GameState, Play, PlayContext } from '../../src/model.ts';
import {
  checkEvents,
  checkGameStates,
  checkPlays,
  parseEvent,
  parseGame,
  parseGameState,
  parsePlay,
  parsePlayer,
  ratingKeys,
} from '../../src/model.ts';

type PlayOutcome = Pick<Play, 'playId'> & Omit<PlayContext, 'initialState'>;
type ClosingGameFixture = Omit<Parameters<typeof checkGameStates>[0], 'plays' | 'states'> & {
  plays: Play[];
  states: GameState[];
  outcomes: PlayOutcome[];
  events: Event[];
};

/** A short Q4 example: kickoff, touchdown, conversion, kickoff, and a Play expiring the Clock. */
export function buildClosingGameFixture({
  conversion = 'extraPoint',
}: {
  conversion?: 'extraPoint' | 'twoPointConversion';
} = {}): ClosingGameFixture {
  const game = parseGame({ gameId: 'gm0001', seasonId: 'TEST', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' });
  const before = {
    gameId: game.gameId,
    playId: 1,
    gameStateSequence: 1,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    possessionTeamId: game.homeTeamId,
    homeScore: 0,
    awayScore: 3,
    homeTimeouts: 3,
    awayTimeouts: 0,
    down: 1,
    yardsToDown: 10,
    yardsToGoal: 75,
    period: 'Q4',
    clockSecondsRemaining: 30,
    clockRunStopStatus: 'stopped',
  };
  const homeScore = conversion === 'extraPoint' ? 7 : 8;
  const plays = [
    parsePlay({
      possessionTeamId: 'CLE',
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: null,
      gameId: game.gameId,
      playId: 1,
      driveNumber: 1,
      playOrder: 1,
      playType: 'kickoff',
      playDurationSeconds: 5,
      clockRunStopAfterPlay: 'stopped',
    }),
    parsePlay({
      possessionTeamId: 'CLE',
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: null,
      gameId: game.gameId,
      playId: 2,
      driveNumber: 1,
      playOrder: 2,
      playType: 'run',
      playDurationSeconds: 10,
      clockRunStopAfterPlay: 'stopped',
    }),
    parsePlay({
      possessionTeamId: 'CLE',
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: null,
      gameId: game.gameId,
      playId: 3,
      driveNumber: 1,
      playOrder: 3,
      playType: conversion,
      playDurationSeconds: 0,
      clockRunStopAfterPlay: 'stopped',
    }),
    parsePlay({
      possessionTeamId: game.awayTeamId,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: null,
      gameId: game.gameId,
      playId: 4,
      driveNumber: 2,
      playOrder: 1,
      playType: 'kickoff',
      playDurationSeconds: 5,
      clockRunStopAfterPlay: 'running',
    }),
    parsePlay({
      possessionTeamId: game.awayTeamId,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: null,
      gameId: game.gameId,
      playId: 5,
      driveNumber: 2,
      playOrder: 2,
      playType: 'run',
      playDurationSeconds: 10,
      clockRunStopAfterPlay: 'expired',
    }),
  ];
  const states = [
    parseGameState({ ...before, down: null, yardsToDown: null }),
    parseGameState({ ...before, playId: 2, gameStateSequence: 2, clockSecondsRemaining: 25 }),
    parseGameState({
      ...before,
      playId: 3,
      gameStateSequence: 3,
      down: null,
      yardsToDown: null,
      yardsToGoal: conversion === 'extraPoint' ? 15 : 2,
      homeScore: 6,
      clockSecondsRemaining: 15,
    }),
    parseGameState({
      ...before,
      playId: 4,
      gameStateSequence: 4,
      down: null,
      yardsToDown: null,
      possessionTeamId: game.awayTeamId,
      homeScore,
      clockSecondsRemaining: 15,
    }),
    parseGameState({
      ...before,
      playId: 5,
      gameStateSequence: 5,
      possessionTeamId: game.awayTeamId,
      homeScore,
      clockSecondsRemaining: 10,
      clockRunStopStatus: 'running',
    }),
    parseGameState({
      ...before,
      playId: 999,
      gameStateSequence: 999,
      down: null,
      yardsToDown: null,
      possessionTeamId: game.awayTeamId,
      homeScore,
      clockSecondsRemaining: 0,
      clockRunStopStatus: 'expired',
    }),
  ];
  const fixture: ClosingGameFixture = {
    game,
    plays,
    states,
    periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
    isComplete: true,
    kickoffReceivingTeamIds: new Map([
      [1, game.homeTeamId],
      [4, game.awayTeamId],
    ]),
    finalSituation: { possessionTeamId: game.awayTeamId, yardsToGoal: 75 },
    // Illustrative names only: this example does not define real Event sequences.
    events: plays.flatMap(play => [
      parseEvent({
        possessionTeamId: play.possessionTeamId,
        mainPlayerId: null,
        relatedPlayerId: null,
        relatedPlayerTeamId: null,
        yardGain: null,
        isPlayStart: true,
        isPlayEnd: play.playId !== 1,
        gameId: play.gameId,
        playId: play.playId,
        eventId: 20,
        eventOrder: 1,
        eventName: 'sampleEvent',
      }),
      ...(play.playId === 1
        ? [
            parseEvent({
              possessionTeamId: play.possessionTeamId,
              mainPlayerId: null,
              relatedPlayerId: null,
              relatedPlayerTeamId: null,
              yardGain: null,
              isPlayStart: false,
              isPlayEnd: true,
              gameId: play.gameId,
              playId: play.playId,
              eventId: 3,
              eventOrder: 2,
              eventName: 'anotherEvent',
            }),
          ]
        : []),
    ]),
    outcomes: plays.map((play, index) => ({
      playId: play.playId,
      possessionTeamIdAfterPlay: states[index].possessionTeamId,
      scoredTouchdown: play.playId === 2,
    })),
  };
  checkClosingGameFixture(fixture);
  return fixture;
}

/** Validate example data before using it as the expected value in a persistence test. */
export function checkClosingGameFixture(fixture: ClosingGameFixture): void {
  checkGameStates(fixture);
  const states = new Map(fixture.states.map(state => [state.playId, state]));
  const outcomes = new Map(fixture.outcomes.map(outcome => [outcome.playId, outcome]));
  assert.equal(outcomes.size, fixture.plays.length, 'Fixture needs one outcome per Play');
  const contexts = fixture.plays.map(play => {
    const initialState = states.get(play.playId);
    const outcome = outcomes.get(play.playId);
    assert.ok(initialState, 'Fixture is missing an initial state');
    assert.ok(outcome, 'Fixture is missing a Play outcome');
    return {
      initialState,
      possessionTeamIdAfterPlay: outcome.possessionTeamIdAfterPlay,
      scoredTouchdown: outcome.scoredTouchdown,
    };
  });
  checkPlays({ plays: fixture.plays, contexts });
  checkEvents({ games: [fixture.game], players: [], plays: fixture.plays, events: fixture.events });
  const ordered = [...fixture.states].sort((a, b) => a.playId - b.playId);
  for (const [index, initial] of ordered.entries()) {
    if (initial.playId === 999) continue;
    const play = fixture.plays.find(item => item.playId === initial.playId);
    const next = ordered[index + 1];
    assert.ok(play);
    assert.ok(next, 'Closing example requires a final state');
    assert.equal(next.period, initial.period, 'Closing example must stay in one Period');
    const endSeconds = initial.clockSecondsRemaining - play.playDurationSeconds;
    if (next.playId === 999) {
      assert.equal(next.clockSecondsRemaining, endSeconds, 'Fixture final Clock must match the last Play');
      assert.equal(
        next.possessionTeamId,
        outcomes.get(play.playId)?.possessionTeamIdAfterPlay,
        'Fixture final possession must match the last outcome',
      );
    } else if (play.clockRunStopAfterPlay === 'running') {
      assert.ok(next.clockSecondsRemaining <= endSeconds, 'Fixture running Clock cannot gain time');
    } else {
      assert.equal(next.clockSecondsRemaining, endSeconds, 'Fixture stopped Clock cannot lose time');
    }
  }
}

/** A recorded kickoff and touchback; generation and Play participant selection remain outside this fixture. */
export function buildKickoffTouchbackFixture() {
  const game = parseGame({ gameId: 'gm0001', seasonId: 'TEST', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' });
  const kicker = parsePlayer({
    playerId: 'pl1002',
    playerName: 'Example Kicker',
    teamId: game.awayTeamId,
    age: 25,
    injuryStatus: 'healthy',
    position: 'K',
    detailedPosition: 'K',
    playerUnit: 'kicking',
    baseRatings: Object.fromEntries(ratingKeys.map(key => [key, 50])),
  });
  const play = parsePlay({
    gameId: game.gameId,
    playId: 1,
    driveNumber: 1,
    playOrder: 1,
    playType: 'kickoff',
    possessionTeamId: game.homeTeamId,
    mainPlayerId: null,
    relatedPlayerId: kicker.playerId,
    relatedPlayerTeamId: kicker.teamId,
    yardGain: null,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: 'stopped',
  });
  const state = parseGameState({
    gameId: game.gameId,
    playId: 1,
    gameStateSequence: 1,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    possessionTeamId: game.homeTeamId,
    homeScore: 0,
    awayScore: 0,
    homeTimeouts: 3,
    awayTimeouts: 3,
    down: null,
    yardsToDown: null,
    yardsToGoal: 35,
    period: 'Q1',
    clockSecondsRemaining: 900,
    clockRunStopStatus: 'stopped',
  });
  const events = [
    parseEvent({ ...play, eventId: 20, eventOrder: 1, eventName: 'kickoff', isPlayStart: true, isPlayEnd: false }),
    parseEvent({ ...play, eventId: 3, eventOrder: 2, eventName: 'touchback', isPlayStart: false, isPlayEnd: true }),
  ];
  const fixture = {
    game,
    players: [kicker],
    plays: [play],
    states: [state],
    events,
    contexts: [{ initialState: state, possessionTeamIdAfterPlay: game.homeTeamId, scoredTouchdown: false }],
    periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
    isComplete: false,
    kickoffReceivingTeamIds: new Map([[1, game.homeTeamId]]),
  };
  checkGameStates(fixture);
  checkPlays(fixture);
  checkEvents({ ...fixture, games: [game] });
  return fixture;
}
