import assert from 'node:assert/strict';
import type { ActionDetails, Event, Game, GameState, Play, PlayContext, Player, PlayType } from '../../src/model.ts';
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
import { casePlayers, makePlayCase } from './play-cases.ts';

type PlayOutcome = Pick<Play, 'playId'> & Omit<PlayContext, 'initialState'>;
type ClosingGameFixture = Omit<Parameters<typeof checkGameStates>[0], 'plays' | 'states'> & {
  plays: Play[];
  states: GameState[];
  outcomes: PlayOutcome[];
  events: Event[];
  players: Player[];
};

/** A validated Q4 scoring sequence, retaining a single Clock timeline through transitions. */
export function buildClosingGameFixture({
  conversion = 'extraPoint',
}: {
  conversion?: 'extraPoint' | 'twoPointConversion';
} = {}): ClosingGameFixture {
  const cases = [
    makePlayCase('kickoff', ['kickoff', 'kickoffReturn', 'tackleInbounds']),
    makePlayCase('rush', ['snap', 'handoff', 'run', 'touchdown']),
    conversion === 'extraPoint'
      ? makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood'])
      : makePlayCase('twoPointConversion', ['snap', 'handoff', 'run', 'twoPointConversionGood']),
    makePlayCase('kickoff', ['kickoff', 'kickoffReturn', 'tackleInbounds']),
    makePlayCase('rush', ['snap', 'run', 'tackleInbounds']),
  ];
  const game = cases[0].games[0];
  function action(value: ActionDetails, flip: boolean) {
    const swapTeam = (team: typeof game.homeTeamId) => (team === game.homeTeamId ? game.awayTeamId : game.homeTeamId);
    const swapPlayer = (id: ActionDetails['mainPlayerId']) => {
      if (id === null || !flip) return id;
      const player = casePlayers.find(p => p.playerId === id);
      assert.ok(player);
      const other = casePlayers.find(
        p => p.playerName === `${swapTeam(player.teamId)} ${player.playerName.split(' ')[1]}`,
      );
      assert.ok(other);
      return other.playerId;
    };
    return {
      possessionTeamId: flip ? swapTeam(value.possessionTeamId) : value.possessionTeamId,
      mainPlayerId: swapPlayer(value.mainPlayerId),
      relatedPlayerId: swapPlayer(value.relatedPlayerId),
      relatedPlayerTeamId:
        value.relatedPlayerTeamId === null
          ? null
          : flip
            ? swapTeam(value.relatedPlayerTeamId)
            : value.relatedPlayerTeamId,
    };
  }
  const groups = [
    [null, null],
    [1, 1],
    [1, 2],
    [null, null],
    [2, 1],
  ];
  const durations = [5, 10, 0, 5, 10];
  const plays = cases.map((c, i) =>
    parsePlay({
      ...c.plays[0],
      ...action(c.plays[0], i >= 3),
      playId: i + 1,
      driveNumber: groups[i][0],
      playOrder: groups[i][1],
      playDurationSeconds: durations[i],
      yardGain: i === 1 ? 80 : c.plays[0].yardGain,
      clockRunStopAfterPlay: i === 4 ? 'expired' : i === 3 ? 'running' : 'stopped',
    }),
  );
  const events = cases.flatMap((c, i) =>
    c.events.map(e =>
      parseEvent({
        ...e,
        ...action(e, i >= 3),
        playId: i + 1,
        eventYards: i === 1 && e.eventName === 'run' ? 80 : e.eventYards,
      }),
    ),
  );
  const score = conversion === 'extraPoint' ? 7 : 8;
  const before = {
    gameId: game.gameId,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    period: 'Q4',
    homeTimeouts: 3,
    awayTimeouts: 0,
    awayScore: 3,
  };
  const states = plays.map((p, i) =>
    parseGameState({
      ...before,
      playId: p.playId,
      gameStateSequence: p.playId,
      possessionTeamId: p.possessionTeamId,
      homeScore: i < 2 ? 0 : i === 2 ? 6 : score,
      down: i === 1 || i === 4 ? 1 : null,
      yardsToDown: i === 1 || i === 4 ? 10 : null,
      yardsToGoal: i === 0 || i === 3 ? 35 : i === 2 ? (conversion === 'extraPoint' ? 15 : 2) : 80,
      clockSecondsRemaining: [30, 25, 15, 15, 10][i],
      clockRunStopStatus: i === 4 ? 'running' : 'stopped',
    }),
  );
  states.push(
    parseGameState({
      ...before,
      playId: 999,
      gameStateSequence: 999,
      possessionTeamId: game.awayTeamId,
      homeScore: score,
      down: null,
      yardsToDown: null,
      yardsToGoal: 72,
      clockSecondsRemaining: 0,
      clockRunStopStatus: 'expired',
    }),
  );
  const fixture: ClosingGameFixture = {
    game,
    plays,
    states,
    events,
    players: structuredClone(casePlayers),
    outcomes: plays.map(p => ({
      playId: p.playId,
      possessionTeamIdAfterPlay: p.possessionTeamId,
      touchdownTeamId: p.playId === 2 ? game.homeTeamId : null,
    })),
    periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
    isComplete: true,
    kickoffReceivingTeamIds: new Map([
      [1, game.homeTeamId],
      [4, game.awayTeamId],
    ]),
    finalSituation: { possessionTeamId: game.awayTeamId, yardsToGoal: 72 },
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
      touchdownTeamId: outcome.touchdownTeamId,
    };
  });
  checkPlays({ plays: fixture.plays, contexts });
  const ordered = [...fixture.states].sort((a, b) => a.playId - b.playId);
  const situations = fixture.plays.map(play => {
    const index = ordered.findIndex(state => state.playId === play.playId);
    return {
      gameId: play.gameId,
      playId: play.playId,
      initialYardsToGoal: ordered[index].yardsToGoal,
      endingYardsToGoal: ordered[index + 1]?.yardsToGoal,
    };
  });
  checkEvents({
    games: [fixture.game],
    players: fixture.players,
    plays: fixture.plays,
    events: fixture.events,
    situations,
  });
  for (const [index, initial] of ordered.entries()) {
    if (initial.playId === 999) continue;
    const play = fixture.plays.find(item => item.playId === initial.playId);
    const next = ordered[index + 1];
    assert.ok(play);
    assert.ok(next, 'Closing example requires a final state');
    if (next.playId !== 999 && next.period !== initial.period) continue;
    assert.equal(next.period, initial.period, 'Final state must stay in the last Play Period');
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

/** Complete branch examples validate records and Clock continuity before a test persists them. */
export function buildPlayTypeGameFixture({
  game,
  playType,
  branch,
  caseOptions,
}: {
  game: Game;
  playType: PlayType;
  branch: readonly string[];
  caseOptions?: Parameters<typeof makePlayCase>[2];
}): ClosingGameFixture {
  const conversion = playType === 'extraPoint' || playType === 'twoPointConversion';
  const target = makePlayCase(playType, branch, caseOptions);
  const cases = conversion ? [makePlayCase('rush', ['snap', 'run', 'touchdown']), target] : [target];
  const plays: Play[] = [];
  const events: Event[] = [];
  const states: GameState[] = [];
  const outcomes: PlayOutcome[] = [];
  for (const [i, c] of cases.entries()) {
    const last = i === cases.length - 1;
    const play = parsePlay({
      ...c.plays[0],
      gameId: game.gameId,
      playId: i + 1,
      playOrder: conversion ? i + 1 : c.plays[0].playOrder,
      playDurationSeconds: conversion ? (last ? 0 : 30) : last ? 30 : 0,
      clockRunStopAfterPlay: 'expired',
    });
    const actions = c.events.map(e => parseEvent({ ...e, gameId: game.gameId, playId: play.playId }));
    plays.push(play);
    events.push(...actions);
    const state = parseGameState({
      gameId: game.gameId,
      playId: play.playId,
      gameStateSequence: play.playId,
      homeTeamId: game.homeTeamId,
      awayTeamId: game.awayTeamId,
      possessionTeamId: play.possessionTeamId,
      homeScore: conversion && last ? 6 : 0,
      awayScore: 0,
      homeTimeouts: 3,
      awayTimeouts: 3,
      down: ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].includes(play.playType) ? null : 1,
      yardsToDown: ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].includes(play.playType) ? null : 10,
      yardsToGoal: conversion && last ? 2 : 60,
      period: 'Q1',
      clockSecondsRemaining: conversion && last ? 0 : 30,
      clockRunStopStatus: conversion && last ? 'expired' : 'stopped',
    });
    states.push(state);
    const end = actions.at(-1);
    assert.ok(end);
    const team =
      end.eventName === 'possessionChange'
        ? end.possessionTeamId === game.homeTeamId
          ? game.awayTeamId
          : game.homeTeamId
        : end.possessionTeamId;
    const touchdown = actions.find(e => e.eventName === 'touchdown');
    outcomes.push({
      playId: play.playId,
      possessionTeamIdAfterPlay: team,
      touchdownTeamId: touchdown?.possessionTeamId ?? null,
    });
    if (last)
      states.push(
        parseGameState({
          ...state,
          playId: 999,
          gameStateSequence: 999,
          possessionTeamId: team,
          down: null,
          yardsToDown: null,
          yardsToGoal: 80,
          clockSecondsRemaining: 0,
          clockRunStopStatus: 'expired',
        }),
      );
  }
  const final = states.at(-1);
  assert.ok(final);
  const fixture: ClosingGameFixture = {
    game,
    plays,
    events,
    states,
    outcomes,
    players: structuredClone(casePlayers),
    periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
    isComplete: true,
    kickoffReceivingTeamIds: new Map(
      plays.filter(p => p.playType === 'kickoff').map(p => [p.playId, p.possessionTeamId]),
    ),
    finalSituation: { possessionTeamId: final.possessionTeamId, yardsToGoal: final.yardsToGoal },
  };
  checkClosingGameFixture(fixture);
  return fixture;
}

/** Rulebook outcome facts can change possession without a possession-change Event. */
export function buildImplicitTurnoverFixture({ missedFieldGoal = false } = {}): ClosingGameFixture {
  const fixture = buildClosingGameFixture();
  const first = missedFieldGoal
    ? makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalMissed'])
    : makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const last = fixture.plays[4];
  fixture.plays = [
    parsePlay({ ...first.plays[0], playDurationSeconds: 5 }),
    parsePlay({ ...last, playId: 2, playDurationSeconds: 25 }),
  ];
  fixture.events = [
    ...first.events,
    ...fixture.events.filter(e => e.playId === 5).map(e => parseEvent({ ...e, playId: 2 })),
  ];
  fixture.states = [
    parseGameState({
      ...fixture.states[1],
      playId: 1,
      gameStateSequence: 1,
      down: 4,
      yardsToDown: 10,
      yardsToGoal: 60,
      clockSecondsRemaining: 30,
      homeScore: 0,
    }),
    parseGameState({
      ...fixture.states[4],
      playId: 2,
      gameStateSequence: 2,
      yardsToGoal: 48,
      clockSecondsRemaining: 25,
      clockRunStopStatus: 'stopped',
      homeScore: 0,
    }),
    parseGameState({ ...fixture.states[5], yardsToGoal: 40, homeScore: 0 }),
  ];
  fixture.outcomes = fixture.plays.map(p => ({
    playId: p.playId,
    possessionTeamIdAfterPlay: fixture.game.awayTeamId,
    touchdownTeamId: null,
  }));
  fixture.kickoffReceivingTeamIds = new Map();
  fixture.finalSituation = { possessionTeamId: fixture.game.awayTeamId, yardsToGoal: 40 };
  checkClosingGameFixture(fixture);
  return fixture;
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
    driveNumber: null,
    playOrder: null,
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
    parseEvent({
      ...play,
      eventYards: -65,
      eventId: 20,
      eventOrder: 1,
      eventName: 'kickoff',
      isPlayStart: true,
      isPlayEnd: false,
    }),
    parseEvent({
      ...play,
      eventYards: null,
      eventId: 3,
      eventOrder: 2,
      eventName: 'touchback',
      isPlayStart: false,
      isPlayEnd: true,
    }),
  ];
  const fixture = {
    game,
    players: [kicker],
    plays: [play],
    states: [state],
    events,
    contexts: [{ initialState: state, possessionTeamIdAfterPlay: game.homeTeamId, touchdownTeamId: null }],
    periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
    isComplete: false,
    kickoffReceivingTeamIds: new Map([[1, game.homeTeamId]]),
  };
  checkGameStates(fixture);
  checkPlays(fixture);
  checkEvents({ ...fixture, games: [game] });
  return fixture;
}

/** An expiring touchdown and its untimed conversion share a Period before final adjudication. */
export function buildUntimedConversionFixture({
  conversion = 'extraPoint',
  period = 'Q1',
}: {
  conversion?: 'extraPoint' | 'twoPointConversion';
  period?: GameState['period'];
} = {}): ClosingGameFixture {
  const fixture = buildClosingGameFixture({ conversion });
  const touchdown = fixture.states[1];
  const tryState = fixture.states[2];
  const final = fixture.states.at(-1);
  assert.ok(final);
  fixture.plays = fixture.plays
    .filter(p => p.playId === 2 || p.playId === 3)
    .map(p =>
      parsePlay({
        ...p,
        playId: p.playId - 1,
        playOrder: p.playId - 1,
        playDurationSeconds: p.playId === 2 ? 15 : 0,
        clockRunStopAfterPlay: 'expired',
      }),
    );
  fixture.events = fixture.events
    .filter(e => e.playId === 2 || e.playId === 3)
    .map(e => parseEvent({ ...e, playId: e.playId - 1 }));
  fixture.states = [
    parseGameState({ ...touchdown, playId: 1, gameStateSequence: 1, period, clockSecondsRemaining: 15 }),
    parseGameState({
      ...tryState,
      playId: 2,
      gameStateSequence: 2,
      period,
      clockSecondsRemaining: 0,
      clockRunStopStatus: 'expired',
    }),
    parseGameState({ ...final, period, possessionTeamId: fixture.game.homeTeamId }),
  ];
  fixture.outcomes = [
    {
      playId: fixture.plays[0].playId,
      possessionTeamIdAfterPlay: fixture.game.homeTeamId,
      touchdownTeamId: fixture.game.homeTeamId,
    },
    { playId: fixture.plays[1].playId, possessionTeamIdAfterPlay: fixture.game.homeTeamId, touchdownTeamId: null },
  ];
  fixture.kickoffReceivingTeamIds = new Map();
  fixture.finalSituation = { possessionTeamId: fixture.game.homeTeamId, yardsToGoal: final.yardsToGoal };
  checkClosingGameFixture(fixture);
  return fixture;
}
