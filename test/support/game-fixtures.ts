import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import type {
  ActionDetails,
  Event,
  Game,
  GameState,
  Play,
  Player,
  PlayerId,
  PlayerInjury,
  PlayerSidelineStats,
  PlayType,
} from '../../src/football-entities.ts';
import {
  FINAL_STATE_PLAY_ID,
  parseEvent,
  parseGame,
  parseGameState,
  parsePlay,
  SNAP_START_EVENTS,
} from '../../src/football-entities.ts';
import { checkGameRecords, type GameOutcome, type GameRecords } from '../../src/game-records.ts';
import { emptyFirstDownCredits, type FirstDownCredits } from '../../src/game-stat-metrics.ts';
import { checkEvents, checkGameStates, checkPlays } from '../../src/record-checks.ts';
import { opposingTeamOf } from '../../src/rulebook/shared.ts';
import { casePlayers, makePlayCase } from './play-cases.ts';

const gameStatsUrl = new URL('../../src/game-stats.ts', import.meta.url);
/** The TypeScript Team reconstruction, loaded by path so fixtures still build where the calculator file is removed;
 * there fixtures carry Snap Counts only. Any other load error fails. */
const reconstructFirstDownCredits: ((records: GameRecords) => ReadonlyMap<PlayerId, FirstDownCredits>) | undefined =
  await import(gameStatsUrl.href).then(
    module => module.reconstructFirstDownCredits,
    (error: unknown) => {
      if (existsSync(gameStatsUrl)) throw error;
      return undefined;
    },
  );

type PlayOutcome = GameOutcome;
type ClosingGameFixture = Omit<Parameters<typeof checkGameStates>[0], 'plays' | 'states'> & {
  plays: Play[];
  states: GameState[];
  outcomes: PlayOutcome[];
  events: Event[];
  sidelineStats: PlayerSidelineStats[];
  /** The Game's Player injuries; every injury Event needs one. */
  injuries: PlayerInjury[];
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
    const swapTeam = (team: typeof game.homeTeamId) => opposingTeamOf(game, team);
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
    leagueId: game.leagueId,
    seasonId: game.seasonId,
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
      playId: FINAL_STATE_PLAY_ID,
      gameStateSequence: FINAL_STATE_PLAY_ID,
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
    sidelineStats: [],
    injuries: [],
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
    isComplete: true,
    kickoffReceivingTeamIds: new Map([
      [1, game.homeTeamId],
      [4, game.awayTeamId],
    ]),
    finalSituation: { possessionTeamId: game.awayTeamId, yardsToGoal: 72 },
  };
  completeFixture(fixture);
  return fixture;
}

/**
 * Fills the fixture's Sideline Stats from its Plays, then checks it. The fixture's 11 Players of each Team are on the field
 * for every action played out: the Plays that start with a Snap, kickoff, or onside kick.
 */
export function completeFixture(fixture: ClosingGameFixture): void {
  fixture.sidelineStats = fixtureSidelineStats(fixture);
  checkClosingGameFixture(fixture);
}

/**
 * Each Team's 11 fixture Players' Sideline Stats: one snap per action played out; none when no action is. A completed
 * Game's Players also carry the Player First Downs its Plays earned, and those Players are among the 11.
 */
export function fixtureSidelineStats(
  records: Pick<GameRecords, 'game' | 'plays' | 'events' | 'players'> & Partial<Pick<GameRecords, 'states'>>,
): PlayerSidelineStats[] {
  const actions = records.plays.filter(play =>
    SNAP_START_EVENTS.has(
      records.events.find(event => event.playId === play.playId && event.eventOrder === 1)?.eventName ?? '',
    ),
  ).length;
  if (!actions) return [];
  const { game } = records;
  const rows = (credits: ReadonlyMap<PlayerId, FirstDownCredits>) =>
    [game.homeTeamId, game.awayTeamId].flatMap(teamId => {
      const roster = records.players.filter(player => player.teamId === teamId);
      const team = [
        ...roster.filter(player => credits.has(player.playerId)),
        ...roster.filter(player => !credits.has(player.playerId)),
      ].slice(0, 11);
      assert.equal(team.length, 11, `the fixture needs 11 Players of ${teamId}`);
      return team.map(player => ({
        gameId: game.gameId,
        leagueId: game.leagueId,
        seasonId: game.seasonId,
        playerId: player.playerId,
        teamId,
        snaps: actions,
        ...(credits.get(player.playerId) ?? emptyFirstDownCredits()),
      }));
    });
  const snapsOnly = rows(new Map());
  const { states } = records;
  if (!reconstructFirstDownCredits || !states?.some(state => state.playId === FINAL_STATE_PLAY_ID)) return snapsOnly;
  return rows(
    reconstructFirstDownCredits({ ...records, states, sidelineStats: snapsOnly, injuries: [], isComplete: true }),
  );
}

/** Validate example data before using it as the expected value in a persistence test. */
export function checkClosingGameFixture(fixture: ClosingGameFixture): void {
  checkGameRecords(fixture);
}

/** Complete branch examples validate records and Clock continuity before a test persists them. */
export function buildPlayTypeGameFixture({
  game,
  playType,
  branch,
  caseOptions,
  initialYardsToGoal = playType === 'kickoff' ? 35 : 60,
  finalYardsToGoal = 80,
}: {
  game: Game;
  playType: PlayType;
  branch: readonly string[];
  caseOptions?: Parameters<typeof makePlayCase>[2];
  initialYardsToGoal?: number;
  finalYardsToGoal?: number;
}): ClosingGameFixture {
  const conversion = playType === 'extraPoint' || playType === 'twoPointConversion';
  const target = makePlayCase(playType, branch, caseOptions);
  const continuation = playType === 'fumble' && branch[0] === 'fumble';
  let prefix = target;
  if (continuation) {
    const split = buildTurnoverSplitFixture();
    prefix = { ...target, plays: [split.plays[0]], events: split.events.filter(e => e.playId === 1) };
    const swapTeam = (team: Game['homeTeamId']) => opposingTeamOf(game, team);
    const swapPlayer = (id: ActionDetails['mainPlayerId']) => {
      if (id === null) return null;
      const player = casePlayers.find(p => p.playerId === id);
      assert.ok(player);
      const other = casePlayers.find(
        p => p.playerName === `${swapTeam(player.teamId)} ${player.playerName.split(' ')[1]}`,
      );
      assert.ok(other);
      return other.playerId;
    };
    const swapAction = (a: ActionDetails) => ({
      ...a,
      possessionTeamId: swapTeam(a.possessionTeamId),
      mainPlayerId: swapPlayer(a.mainPlayerId),
      relatedPlayerId: swapPlayer(a.relatedPlayerId),
      relatedPlayerTeamId: a.relatedPlayerTeamId === null ? null : swapTeam(a.relatedPlayerTeamId),
    });
    target.plays = target.plays.map(p => parsePlay({ ...p, ...swapAction(p), driveNumber: null, playOrder: null }));
    target.events = target.events.map(e => parseEvent({ ...e, ...swapAction(e) }));
  }
  const cases = conversion
    ? [makePlayCase('rush', ['snap', 'run', 'touchdown']), target]
    : continuation
      ? [prefix, target]
      : [target];
  const plays: Play[] = [];
  const events: Event[] = [];
  const states: GameState[] = [];
  const outcomes: PlayOutcome[] = [];
  for (const [i, c] of cases.entries()) {
    const last = i === cases.length - 1;
    const play = parsePlay({
      ...c.plays[0],
      gameId: game.gameId,
      leagueId: game.leagueId,
      seasonId: game.seasonId,
      playId: i + 1,
      playOrder: conversion ? i + 1 : c.plays[0].playOrder,
      playDurationSeconds: conversion ? (last ? 0 : 30) : last ? 30 : 0,
      clockRunStopAfterPlay: continuation && !last ? 'running' : 'expired',
    });
    const actions = c.events.map(e =>
      parseEvent({ ...e, gameId: game.gameId, leagueId: game.leagueId, seasonId: game.seasonId, playId: play.playId }),
    );
    plays.push(play);
    events.push(...actions);
    const state =
      continuation && last
        ? parseGameState({ ...states[0], playId: play.playId, gameStateSequence: play.playId })
        : parseGameState({
            leagueId: game.leagueId,
            seasonId: game.seasonId,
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
            yardsToDown: ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].includes(play.playType)
              ? null
              : Math.min(10, initialYardsToGoal),
            yardsToGoal: conversion && last ? 2 : initialYardsToGoal,
            period: 'Q1',
            clockSecondsRemaining: conversion && last ? 0 : 30,
            clockRunStopStatus: conversion && last ? 'expired' : 'stopped',
          });
    states.push(state);
    const end = actions.at(-1);
    assert.ok(end);
    const team =
      end.eventName === 'possessionChange' ? opposingTeamOf(game, end.possessionTeamId) : end.possessionTeamId;
    const touchdown = actions.find(e => e.eventName === 'touchdown' && e.isRecorded);
    outcomes.push({
      playId: play.playId,
      possessionTeamIdAfterPlay: team,
      touchdownTeamId: touchdown?.possessionTeamId ?? null,
    });
    if (last)
      states.push(
        parseGameState({
          ...state,
          playId: FINAL_STATE_PLAY_ID,
          gameStateSequence: FINAL_STATE_PLAY_ID,
          possessionTeamId: team,
          down: null,
          yardsToDown: null,
          yardsToGoal: finalYardsToGoal,
          clockSecondsRemaining: 0,
          clockRunStopStatus: 'expired',
        }),
      );
  }
  const final = states.at(-1);
  assert.ok(final);
  const fixture: ClosingGameFixture = {
    sidelineStats: [],
    injuries: [],
    game,
    plays,
    events,
    states,
    outcomes,
    players: casePlayers.map(player => ({ ...structuredClone(player), seasonId: game.seasonId })),
    isComplete: true,
    kickoffReceivingTeamIds: new Map(
      plays.filter(p => p.playType === 'kickoff').map(p => [p.playId, p.possessionTeamId]),
    ),
    finalSituation: { possessionTeamId: final.possessionTeamId, yardsToGoal: final.yardsToGoal },
  };
  completeFixture(fixture);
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
  completeFixture(fixture);
  return fixture;
}

/** A recorded kickoff and touchback; generation and Play participant selection remain outside this fixture. */
/** The opening kickoff, kicked by the NE case kicker for a touchback, with both case rosters on the field. */
export function buildKickoffTouchbackFixture() {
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
  const kicker = casePlayers.find(player => player.teamId === game.awayTeamId && player.detailedPosition === 'K');
  assert.ok(kicker);
  const play = parsePlay({
    leagueId: game.leagueId,
    seasonId: game.seasonId,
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
    leagueId: game.leagueId,
    seasonId: game.seasonId,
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
      eventDetails: null,
      isRecorded: true,
      eventYards: -65,
      eventId: 20,
      eventOrder: 1,
      eventName: 'kickoff',
      isPlayStart: true,
      isPlayEnd: false,
    }),
    parseEvent({
      ...play,
      eventDetails: null,
      isRecorded: true,
      eventYards: null,
      eventId: 3,
      eventOrder: 2,
      eventName: 'touchback',
      isPlayStart: false,
      isPlayEnd: true,
    }),
  ];
  const records = { game, players: structuredClone(casePlayers), plays: [play], events };
  const fixture = {
    ...records,
    states: [state],
    sidelineStats: fixtureSidelineStats(records),
    injuries: [],
    contexts: [{ initialState: state, possessionTeamIdAfterPlay: game.homeTeamId, touchdownTeamId: null }],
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
  const overtimeTimeouts = period === 'OT' ? { homeTimeouts: 2, awayTimeouts: 2 } : {};
  fixture.states = [
    parseGameState({
      ...touchdown,
      ...overtimeTimeouts,
      playId: 1,
      gameStateSequence: 1,
      period,
      clockSecondsRemaining: 15,
    }),
    parseGameState({
      ...tryState,
      ...overtimeTimeouts,
      playId: 2,
      gameStateSequence: 2,
      period,
      clockSecondsRemaining: 0,
      clockRunStopStatus: 'expired',
    }),
    parseGameState({ ...final, ...overtimeTimeouts, period, possessionTeamId: fixture.game.homeTeamId }),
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
  completeFixture(fixture);
  return fixture;
}

/** Worked 15-yard interception, 20-yard return, and lost fumble returned seven yards. */
export function buildTurnoverSplitFixture({
  firstType = 'interception',
}: {
  firstType?: 'interception' | 'fieldGoal' | 'punt';
} = {}): ClosingGameFixture {
  const first =
    firstType === 'fieldGoal'
      ? makePlayCase('fieldGoal', [
          'snap',
          'fieldGoalKick',
          'fieldGoalMissed',
          'possessionChange',
          'fieldGoalReturn',
          'tackleInbounds',
        ])
      : firstType === 'punt'
        ? makePlayCase('punt', ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'])
        : makePlayCase('pass', [
            'snap',
            'dropback',
            'interception',
            'possessionChange',
            'interceptionReturn',
            'tackleInbounds',
          ]);
  const recovered = makePlayCase(
    'rush',
    ['snap', 'handoff', 'run', 'fumble', 'fumbleLost', 'possessionChange', 'fumbleReturn', 'tackleInbounds'],
    { eventYards: { 6: 7 } },
  );
  const game = first.games[0];
  const swapTeam = (team: Game['homeTeamId']) => opposingTeamOf(game, team);
  const swapPlayer = (id: ActionDetails['mainPlayerId']) => {
    if (id === null) return null;
    const player = casePlayers.find(p => p.playerId === id);
    assert.ok(player);
    const result = casePlayers.find(
      p => p.playerName === `${swapTeam(player.teamId)} ${player.playerName.split(' ')[1]}`,
    );
    assert.ok(result);
    return result.playerId;
  };
  const firstActions = first.events.slice(0, -1).map((e, i, a) => parseEvent({ ...e, isPlayEnd: i === a.length - 1 }));
  const nextActions = recovered.events.slice(3).map((e, i, a) =>
    parseEvent({
      ...e,
      playId: 2,
      eventOrder: i + 1,
      isPlayStart: i === 0,
      isPlayEnd: i === a.length - 1,
      possessionTeamId: swapTeam(e.possessionTeamId),
      mainPlayerId: swapPlayer(e.mainPlayerId),
      relatedPlayerId: swapPlayer(e.relatedPlayerId),
      relatedPlayerTeamId: e.relatedPlayerTeamId === null ? null : swapTeam(e.relatedPlayerTeamId),
    }),
  );
  const plays = [
    parsePlay({ ...first.plays[0], playDurationSeconds: 5, clockRunStopAfterPlay: 'running' }),
    parsePlay({
      ...recovered.plays[0],
      playId: 2,
      driveNumber: null,
      playOrder: null,
      possessionTeamId: game.awayTeamId,
      mainPlayerId: nextActions[0].mainPlayerId,
      relatedPlayerId: nextActions[1].relatedPlayerId,
      relatedPlayerTeamId: nextActions[1].relatedPlayerTeamId,
      yardGain: -7,
      playDurationSeconds: 3,
      clockRunStopAfterPlay: 'expired',
    }),
  ];
  const initial = parseGameState({
    leagueId: game.leagueId,
    seasonId: game.seasonId,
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
    down: 1,
    yardsToDown: 10,
    yardsToGoal: 70,
    period: 'Q1',
    clockSecondsRemaining: 8,
    clockRunStopStatus: 'stopped',
  });
  const states = [
    initial,
    parseGameState({ ...initial, playId: 2, gameStateSequence: 2 }),
    parseGameState({
      ...initial,
      playId: FINAL_STATE_PLAY_ID,
      gameStateSequence: FINAL_STATE_PLAY_ID,
      down: null,
      yardsToDown: null,
      yardsToGoal: 68,
      clockSecondsRemaining: 0,
      clockRunStopStatus: 'expired',
    }),
  ];
  const fixture: ClosingGameFixture = {
    sidelineStats: [],
    injuries: [],
    game,
    plays,
    states,
    events: [...firstActions, ...nextActions],
    players: structuredClone(casePlayers),
    outcomes: [
      { playId: plays[0].playId, possessionTeamIdAfterPlay: game.awayTeamId, touchdownTeamId: null },
      { playId: plays[1].playId, possessionTeamIdAfterPlay: game.homeTeamId, touchdownTeamId: null },
    ],
    isComplete: true,
    kickoffReceivingTeamIds: new Map(),
    finalSituation: { possessionTeamId: game.homeTeamId, yardsToGoal: 68 },
  };
  completeFixture(fixture);
  return fixture;
}

/** Accepted or offsetting penalty examples pass the same complete-record seam as stored Games. */
export function buildPenaltyGameFixture({
  cancelTouchdown = false,
  offset = false,
}: {
  cancelTouchdown?: boolean;
  offset?: boolean;
} = {}): ClosingGameFixture {
  const game = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']).games[0];
  const fixture = buildPlayTypeGameFixture({ game, playType: 'rush', branch: ['snap', 'run', 'tackleInbounds'] });
  const first = fixture.plays[0];
  const play = parsePlay({
    ...first,
    playType: 'penalty',
    mainPlayerId: 'pl1002',
    relatedPlayerId: offset ? 'pl1106' : null,
    relatedPlayerTeamId: offset ? 'NE' : null,
    yardGain: offset ? 0 : -10,
  });
  const actions = fixture.events.map((e, i) =>
    parseEvent({
      ...e,
      isRecorded: false,
      isPlayEnd: false,
      ...(cancelTouchdown && i === fixture.events.length - 1
        ? { eventName: 'touchdown', relatedPlayerId: null, relatedPlayerTeamId: null }
        : {}),
    }),
  );
  const flag = (defense: boolean) =>
    parseEvent({
      leagueId: game.leagueId,
      seasonId: game.seasonId,
      gameId: game.gameId,
      playId: first.playId,
      eventId: defense ? 501 : 500,
      eventOrder: 1,
      eventName: 'flag',
      eventDetails: 'holding',
      isRecorded: true,
      possessionTeamId: game.homeTeamId,
      mainPlayerId: defense ? null : 'pl1002',
      relatedPlayerId: defense ? 'pl1106' : null,
      relatedPlayerTeamId: defense ? 'NE' : null,
      eventYards: null,
      isPlayStart: false,
      isPlayEnd: false,
    });
  const events = [
    actions[0],
    flag(false),
    actions[1],
    ...(offset ? [flag(true)] : []),
    ...actions.slice(2),
    parseEvent({
      leagueId: game.leagueId,
      seasonId: game.seasonId,
      gameId: game.gameId,
      playId: first.playId,
      eventId: 502,
      eventOrder: 1,
      eventName: offset ? 'penaltiesOffset' : 'penaltyAccepted',
      eventDetails: offset ? null : 'scrimmage',
      eventYards: offset ? null : -10,
      isRecorded: true,
      possessionTeamId: game.homeTeamId,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      isPlayStart: false,
      isPlayEnd: true,
    }),
  ].map((e, i, a) => parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === a.length - 1 }));
  fixture.plays = [play];
  fixture.events = events;
  completeFixture(fixture);
  return fixture;
}

/** A six-second scoring Play ends the Game at OT 6:41 without consuming unplayed time. */
export function buildOvertimeFinishFixture(): ClosingGameFixture {
  const game = makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).games[0];
  const fixture = buildPlayTypeGameFixture({
    game,
    playType: 'fieldGoal',
    branch: ['snap', 'fieldGoalKick', 'fieldGoalGood'],
  });
  fixture.plays = fixture.plays.map(play =>
    parsePlay({ ...play, playDurationSeconds: 6, clockRunStopAfterPlay: 'stopped' }),
  );
  fixture.states = fixture.states.map(state =>
    parseGameState({
      ...state,
      period: 'OT',
      homeTimeouts: 2,
      awayTimeouts: 2,
      clockSecondsRemaining: state.playId === FINAL_STATE_PLAY_ID ? 401 : 407,
      clockRunStopStatus: 'stopped',
      homeScore: state.playId === FINAL_STATE_PLAY_ID ? 3 : 0,
    }),
  );
  completeFixture(fixture);
  return fixture;
}

/** Two non-scoring rushes in one Drive distinguish Game totals from a longest action. */
export function buildTwoRushFixture({
  firstYards = 8,
  secondYards = 5,
}: {
  firstYards?: number;
  secondYards?: number;
} = {}): ClosingGameFixture {
  const fixture = buildPlayTypeGameFixture({
    game: parseGame({
      leagueId: 'TEST',
      scheduledGameId: 'gm0001',
      gameId: 'gm0001',
      seasonId: 'TEST',
      week: 1,
      homeTeamId: 'CLE',
      awayTeamId: 'NE',
      periodSeconds: 900,
    }),
    playType: 'rush',
    branch: ['snap', 'handoff', 'run', 'tackleInbounds'],
    caseOptions: { eventYards: { 2: firstYards } },
  });
  const first = fixture.plays[0];
  fixture.plays = [
    parsePlay({ ...first, playDurationSeconds: 5, clockRunStopAfterPlay: 'stopped' }),
    parsePlay({ ...first, playId: 2, playOrder: 2, yardGain: secondYards, playDurationSeconds: 25 }),
  ];
  fixture.events = [
    ...fixture.events,
    ...fixture.events.map(e =>
      parseEvent({ ...e, playId: 2, eventYards: e.eventName === 'run' ? secondYards : e.eventYards }),
    ),
  ];
  fixture.states = [
    fixture.states[0],
    parseGameState({
      ...fixture.states[0],
      playId: 2,
      gameStateSequence: 2,
      down: 2,
      yardsToDown: 10 - firstYards,
      yardsToGoal: 60 - firstYards,
      clockSecondsRemaining: 25,
    }),
    parseGameState({ ...fixture.states[1], yardsToGoal: 60 - firstYards - secondYards }),
  ];
  fixture.outcomes = [fixture.outcomes[0], { ...fixture.outcomes[0], playId: fixture.plays[1].playId }];
  fixture.finalSituation = { possessionTeamId: fixture.game.homeTeamId, yardsToGoal: 60 - firstYards - secondYards };
  completeFixture(fixture);
  return fixture;
}

/** Historical interception and return are cancelled by an accepted offensive foul. */
export function buildCancelledInterceptionFixture(): ClosingGameFixture {
  const fixture = buildPlayTypeGameFixture({
    game: parseGame({
      leagueId: 'TEST',
      scheduledGameId: 'gm0001',
      gameId: 'gm0001',
      seasonId: 'TEST',
      week: 1,
      homeTeamId: 'CLE',
      awayTeamId: 'NE',
      periodSeconds: 900,
    }),
    playType: 'interception',
    branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'tackleInbounds'],
  });
  const penalty = buildPenaltyGameFixture();
  const flag = penalty.events.find(e => e.eventName === 'flag');
  const accepted = penalty.events.find(e => e.eventName === 'penaltyAccepted');
  assert.ok(flag && accepted);
  fixture.plays = fixture.plays.map(p =>
    parsePlay({
      ...p,
      playType: 'penalty',
      mainPlayerId: 'pl1002',
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: -10,
    }),
  );
  fixture.events = [flag, ...fixture.events.map(e => parseEvent({ ...e, isRecorded: false })), accepted].map(
    (e, i, all) => parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
  );
  fixture.states = fixture.states.map(s =>
    s.playId === FINAL_STATE_PLAY_ID
      ? parseGameState({ ...s, possessionTeamId: fixture.game.homeTeamId, yardsToGoal: 70 })
      : s,
  );
  fixture.outcomes = fixture.outcomes.map(o => ({ ...o, possessionTeamIdAfterPlay: fixture.game.homeTeamId }));
  fixture.finalSituation = { possessionTeamId: fixture.game.homeTeamId, yardsToGoal: 70 };
  completeFixture(fixture);
  return fixture;
}

/** Same final spot, with enforcement either linked to the punt or a new false start. */
export function buildPuntPenaltyFixture({ linkedToPunt = true }: { linkedToPunt?: boolean } = {}): ClosingGameFixture {
  const fixture = buildPlayTypeGameFixture({
    game: parseGame({
      leagueId: 'TEST',
      scheduledGameId: 'gm0001',
      gameId: 'gm0001',
      seasonId: 'TEST',
      week: 1,
      homeTeamId: 'CLE',
      awayTeamId: 'NE',
      periodSeconds: 900,
    }),
    playType: 'punt',
    branch: ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
  });
  const penalty = buildPenaltyGameFixture();
  const originalFlag = penalty.events.find(e => e.eventName === 'flag');
  const originalAccepted = penalty.events.find(e => e.eventName === 'penaltyAccepted');
  assert.ok(originalFlag && originalAccepted);
  const flag = parseEvent({
    ...originalFlag,
    possessionTeamId: fixture.game.awayTeamId,
    mainPlayerId: 'pl1102',
    eventDetails: linkedToPunt ? 'holding' : 'falseStart',
  });
  const accepted = parseEvent({
    ...originalAccepted,
    playId: 2,
    possessionTeamId: fixture.game.awayTeamId,
    eventDetails: linkedToPunt ? 'tackOn' : 'scrimmage',
    eventYards: -5,
  });
  const firstEvents = linkedToPunt ? [...fixture.events, flag] : fixture.events;
  const secondEvents = linkedToPunt ? [accepted] : [parseEvent({ ...flag, playId: 2 }), accepted];
  fixture.events = [
    ...firstEvents.map((e, i, all) =>
      parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
    ),
    ...secondEvents.map((e, i, all) =>
      parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
    ),
  ];
  fixture.plays = [
    parsePlay({ ...fixture.plays[0], playDurationSeconds: 5, clockRunStopAfterPlay: 'stopped' }),
    parsePlay({
      ...penalty.plays[0],
      playId: 2,
      driveNumber: linkedToPunt ? null : 2,
      playOrder: linkedToPunt ? null : 1,
      possessionTeamId: fixture.game.awayTeamId,
      mainPlayerId: 'pl1102',
      yardGain: -5,
      playDurationSeconds: 25,
    }),
  ];
  const final = fixture.states[1];
  fixture.states = [
    fixture.states[0],
    parseGameState({
      ...final,
      playId: 2,
      gameStateSequence: 2,
      down: 1,
      yardsToDown: 10,
      clockSecondsRemaining: 25,
      clockRunStopStatus: 'stopped',
    }),
    parseGameState({ ...final, yardsToGoal: 85 }),
  ];
  fixture.outcomes = [
    fixture.outcomes[0],
    { playId: fixture.plays[1].playId, possessionTeamIdAfterPlay: fixture.game.awayTeamId, touchdownTeamId: null },
  ];
  fixture.finalSituation = { possessionTeamId: fixture.game.awayTeamId, yardsToGoal: 85 };
  completeFixture(fixture);
  return fixture;
}

/** Two recorded makes with separate distances prove longest is a maximum, not a sum. */
export function buildTwoFieldGoalFixture(): ClosingGameFixture {
  const fixture = buildTwoRushFixture();
  const kick = makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']);
  fixture.plays = fixture.plays.map((p, i) =>
    parsePlay({
      ...kick.plays[0],
      playId: p.playId,
      playOrder: p.playOrder,
      playDurationSeconds: p.playDurationSeconds,
      clockRunStopAfterPlay: p.clockRunStopAfterPlay,
      yardGain: i === 0 ? 47 : 35,
    }),
  );
  fixture.events = fixture.plays.flatMap(p => kick.events.map(e => parseEvent({ ...e, playId: p.playId })));
  fixture.states = fixture.states.map(s =>
    parseGameState({
      ...s,
      homeScore: s.playId === 1 ? 0 : s.playId === 2 ? 3 : 6,
      yardsToGoal: s.playId === 1 ? 30 : 18,
    }),
  );
  fixture.finalSituation = { possessionTeamId: fixture.game.homeTeamId, yardsToGoal: 18 };
  completeFixture(fixture);
  return fixture;
}

/** A punt and its return remain historical action after accepted holding cancels them. */
export function buildCancelledPuntFixture(ending: 'return' | 'block' = 'return'): ClosingGameFixture {
  const fixture = buildCancelledInterceptionFixture();
  const punt = makePlayCase(
    'punt',
    ending === 'block'
      ? ['snap', 'punt', 'puntBlocked', 'possessionChange']
      : ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
  );
  const flag = fixture.events.find(e => e.eventName === 'flag');
  const accepted = fixture.events.find(e => e.eventName === 'penaltyAccepted');
  assert.ok(flag && accepted);
  fixture.events = [flag, ...punt.events.map(e => parseEvent({ ...e, isRecorded: false })), accepted].map((e, i, all) =>
    parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
  );
  completeFixture(fixture);
  return fixture;
}
