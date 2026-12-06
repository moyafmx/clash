import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type Event,
  type GameState,
  type Play,
  parseEvent,
  parseGameState,
  parsePlay,
} from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { createRulebook, type RulebookResult } from '../src/rulebook.ts';
import { dbTest } from './support/db-test.ts';
import { caseGame, casePlayers, makePlayCase } from './support/play-cases.ts';
import { checkStatsRoundTrips } from './support/stored-game.ts';

const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
const periodSeconds = 300;
type Input = Parameters<ReturnType<typeof createRulebook>['adjudicatePlay']>[0];
type GameStateValues = Input['initialState'];

/** The case fixtures put CLE on offense; NE's actions mirror them onto the other Team and its Players. */
function forTeam(events: readonly Event[], team: string): Event[] {
  if (team === home) return [...events];
  const swapTeam = (value: string | null) => (value === home ? away : value === away ? home : value);
  const swapPlayer = (value: string | null) =>
    value?.startsWith('pl10') ? `pl11${value.slice(4)}` : value?.startsWith('pl11') ? `pl10${value.slice(4)}` : value;
  return events.map(event =>
    parseEvent({
      ...event,
      possessionTeamId: swapTeam(event.possessionTeamId),
      relatedPlayerTeamId: swapTeam(event.relatedPlayerTeamId),
      mainPlayerId: swapPlayer(event.mainPlayerId),
      relatedPlayerId: swapPlayer(event.relatedPlayerId),
    }),
  );
}

/** New Kickoffs record first touch immediately after the kick. */
function withFirstTouch(events: readonly Event[]): Event[] {
  const [kick, ...rest] = events;
  assert.ok(kick);
  const touch = { ...kick, eventId: 300, eventName: 'kickFirstTouch', eventDetails: 'landingZone', eventYards: null };
  return [kick, { ...touch, relatedPlayerId: null, relatedPlayerTeamId: null } as Event, ...rest].map(
    (event, index, all) =>
      parseEvent({ ...event, eventOrder: index + 1, isPlayStart: index === 0, isPlayEnd: index === all.length - 1 }),
  );
}

/** Drives the Rulebook like the simulation: it supplies Play IDs, Drive context, and each Play's Initial Game State. */
class Recorder {
  rulebook: ReturnType<typeof createRulebook>;
  plays: Play[] = [];
  events: Event[] = [];
  states: GameState[] = [];
  results: RulebookResult[] = [];
  next: GameStateValues;

  constructor(overtimeToss?: Parameters<typeof createRulebook>[0]['overtimeToss']) {
    this.rulebook = createRulebook({
      game: caseGame,
      firstPeriodSeconds: periodSeconds,
      toss: () => 'home',
      overtimeToss,
    });
    this.next = this.rulebook.openingSetup.initialState;
  }

  private state(values: GameStateValues, playId: number) {
    this.states.push(parseGameState({ ...values, playId, gameStateSequence: playId }));
  }

  /** A Drive stays active only while its Team keeps the ball with no Transition Play in between. */
  private driveContext() {
    const lastDriveNumber = Math.max(0, ...this.plays.map(play => play.driveNumber ?? 0));
    const last = this.plays.at(-1);
    return last?.driveNumber != null && last.playOrder != null && last.possessionTeamId === this.next.possessionTeamId
      ? { lastDriveNumber, active: { possessionTeamId: last.possessionTeamId, lastPlayOrder: last.playOrder } }
      : { lastDriveNumber };
  }

  private overtimeHistory() {
    const ids = new Set(this.states.filter(state => state.period === 'OT').map(state => state.playId));
    return {
      plays: this.plays.filter(play => ids.has(play.playId)),
      events: this.events.filter(event => ids.has(event.playId)),
    };
  }

  play(
    startingPlayType: Input['startingPlayType'],
    events: readonly Event[],
    seconds: number | 'rest',
    setup?: Play['playType'],
  ): RulebookResult {
    const initialState = setup ? (this.results.at(-1)?.nextPlaySetups?.get(setup) ?? this.next) : this.next;
    this.next = initialState;
    const lastUsedPlayId = this.plays.length;
    const result = this.rulebook.adjudicatePlay({
      initialState,
      events,
      lastUsedPlayId,
      startingPlayType,
      elapsedClockSeconds: seconds === 'rest' ? initialState.clockSecondsRemaining : seconds,
      driveContext: this.driveContext(),
      overtimeHistory: this.overtimeHistory(),
    } as Input);
    result.plays.forEach((play, offset) => {
      // A continuation copies the action's state; separate enforcement starts where the action ended.
      const enforcement = play.playType === 'penalty' && offset > 0 ? result.enforcementInitialState : undefined;
      this.state((play.playType === 'clock' ? result.clockInitialState : enforcement) ?? initialState, play.playId);
    });
    this.plays.push(...result.plays);
    this.events.push(...result.events);
    this.results.push(result);
    this.next = result.resultingState;
    return result;
  }

  /** The simulation's running Clock reaches 2:00 between Plays. */
  warn() {
    const play = this.plays.at(-1);
    assert.ok(play);
    const warned = this.rulebook.adjudicateClock({
      kind: 'warning',
      state: this.next,
      lastUsedPlayId: play.playId,
      driveContext: this.driveContext(),
      overtimeHistory: this.overtimeHistory(),
    });
    this.state(this.next, play.playId + 1);
    this.plays.push(...warned.plays);
    this.events.push(...warned.events);
    this.next = warned.resultingState;
  }

  timeout(callingTeamId: typeof home) {
    const result = this.rulebook.adjudicateClock({
      kind: 'timeout',
      callingTeamId,
      elapsedClockSeconds: 0,
      state: this.next,
      lastUsedPlayId: this.plays.length,
      driveContext: this.driveContext(),
      nextPlaySetups: this.results.at(-1)?.nextPlaySetups,
      overtimeHistory: this.overtimeHistory(),
    });
    this.state(this.next, this.plays.length + 1);
    this.plays.push(...result.plays);
    this.events.push(...result.events);
    this.results.push(result);
    this.next = result.resultingState;
  }

  expireOvertime() {
    const result = this.rulebook.adjudicateClock({
      kind: 'periodEnd',
      state: this.next,
      lastUsedPlayId: this.plays.length,
      driveContext: this.driveContext(),
      overtimeHistory: this.overtimeHistory(),
    });
    this.state(this.next, this.plays.length + 1);
    this.plays.push(...result.plays);
    this.events.push(...result.events);
    this.next = result.resultingState;
  }

  /** Adds the final Game State after End of Game. */
  finish() {
    if (this.events.at(-1)?.eventName === 'endOfGame')
      this.states.push(parseGameState({ ...this.next, playId: 999, gameStateSequence: 999 }));
    const lengths = { Q1: periodSeconds, Q2: periodSeconds, Q3: periodSeconds, Q4: periodSeconds, OT: 600 };
    return {
      game: caseGame,
      players: casePlayers,
      plays: this.plays,
      events: this.events,
      states: this.states,
      periodSeconds: lengths,
      isComplete: true,
      kickoffReceivingTeamIds: new Map(
        this.plays.filter(play => play.playType === 'kickoff').map(play => [play.playId, play.possessionTeamId]),
      ),
    };
  }
}

const accepted = (template: Event, foul: string, yards: number, team: string) => {
  const base = { ...template, possessionTeamId: team, eventYards: null, eventDetails: null };
  return [
    parseEvent({
      ...base,
      eventName: 'flag',
      eventDetails: foul,
      mainPlayerId: null,
      relatedPlayerId: team === away ? 'pl1002' : 'pl1102',
      relatedPlayerTeamId: team === away ? home : away,
    }),
    parseEvent({
      ...base,
      eventName: 'penaltyAccepted',
      eventDetails: 'tackOn',
      eventYards: yards,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
    }),
  ];
};
const numbered = (events: readonly Event[]) =>
  events.map((event, index) =>
    parseEvent({
      ...event,
      eventId: index + 1,
      eventOrder: index + 1,
      isPlayStart: index === 0,
      isPlayEnd: index === events.length - 1,
    }),
  );

function playRegulationGame(options: { halftimeTimeout?: true; boundaryFouls?: true } = {}) {
  const game = new Recorder();
  const rush = (team: string, yards = 8) =>
    forTeam(makePlayCase('rush', ['snap', 'run', 'tackleInbounds'], { eventYards: { 1: yards } }).events, team);

  // Q1: CLE takes the opening touchback and drives; NE intercepts, then runs out the Period.
  game.play('kickoff', withFirstTouch(makePlayCase('kickoff', ['kickoff', 'touchback']).events), 0);
  assert.deepEqual([game.next.possessionTeamId, game.next.yardsToGoal], [home, 80]);
  game.play('rush', rush(home), 40);
  game.play('pass', makePlayCase('pass', ['snap', 'dropback', 'passComplete', 'tackleInbounds']).events, 30);
  const intercepted = makePlayCase('interception', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]).events;
  const last = intercepted.at(-1);
  assert.ok(last);
  // After NE's return, CLE commits unnecessary roughness: a separate enforcement Play outside any Drive.
  const turnover = game.play(
    'pass',
    numbered([...intercepted, ...accepted(last, 'unnecessaryRoughness', 15, away)]),
    200,
  );
  assert.deepEqual(
    turnover.plays.map(play => [play.playType, play.driveNumber]),
    [
      ['interception', 1],
      ['penalty', null],
    ],
  );
  assert.deepEqual([game.next.possessionTeamId, game.next.down, game.next.clockRunStopStatus], [away, 1, 'stopped']);
  const q1Run = rush(away);
  const q1End = game.play(
    'rush',
    options.boundaryFouls ? numbered([...q1Run, ...accepted(q1Run[2], 'unnecessaryRoughness', 15, away)]) : q1Run,
    'rest',
  );
  assert.equal(q1End.events.at(-1)?.eventName, 'endOfQuarter');
  assert.deepEqual(q1End.endingClock, { period: 'Q1', clockSecondsRemaining: 0, clockRunStopStatus: 'expired' });
  // NE's 8-yard run carries into Q2 as second and 2.
  assert.deepEqual([game.next.period, game.next.possessionTeamId, game.next.down], ['Q2', away, 2]);

  // Q2: NE scores on a long run that crosses 2:00, kicks the extra point, and kicks off; CLE runs out the half.
  const touchdownYards = game.next.yardsToGoal;
  const touchdown = game.play(
    'rush',
    forTeam(makePlayCase('rush', ['snap', 'run', 'touchdown'], { eventYards: { 1: touchdownYards } }).events, away),
    190,
  );
  assert.deepEqual(
    touchdown.events.slice(-2).map(event => event.eventName),
    ['touchdown', 'twoMinuteWarning'],
  );
  game.play(
    'extraPoint',
    forTeam(makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events, away),
    0,
    'extraPoint',
  );
  game.play(
    'kickoff',
    withFirstTouch(
      makePlayCase('kickoff', ['kickoff', 'kickoffReturn', 'tackleInbounds'], { eventYards: { 0: -57 } }).events,
    ),
    6,
    'kickoff',
  );
  const lastRush = rush(home, 10);
  const [flag, acceptance] = accepted(lastRush[2], 'holding', 5, home);
  const half = game.play(
    'rush',
    options.boundaryFouls
      ? numbered([
          ...lastRush.map(event => parseEvent({ ...event, isRecorded: false })),
          flag,
          parseEvent({ ...acceptance, eventDetails: 'scrimmage' }),
        ])
      : lastRush,
    'rest',
  );
  assert.equal(half.events.at(-1)?.eventName, 'halftime');
  // CLE received the opening Kickoff, so CLE kicks to start the second half.
  assert.deepEqual([game.next.period, game.next.possessionTeamId, game.next.homeTimeouts], ['Q3', away, 3]);

  if (options.halftimeTimeout) {
    game.timeout(away);
    assert.equal(game.next.awayTimeouts, 2);
  }

  // Q3: NE takes a touchback and punts; CLE fair-catches and runs out the Period.
  game.play('kickoff', forTeam(withFirstTouch(makePlayCase('kickoff', ['kickoff', 'touchback']).events), away), 0);
  game.play(
    'punt',
    forTeam(
      makePlayCase('punt', ['snap', 'punt', 'possessionChange', 'fairCatch'], { eventYards: { 1: 40 } }).events,
      away,
    ),
    7,
  );
  game.play('rush', rush(home, 50), 'rest');
  assert.deepEqual([game.next.period, game.next.possessionTeamId], ['Q4', home]);

  // Q4: CLE kicks a Field Goal; NE runs until 2:08, the warning comes between Plays, and NE runs out regulation.
  game.play('fieldGoal', makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).events, 5);
  game.play(
    'kickoff',
    forTeam(withFirstTouch(makePlayCase('kickoff', ['kickoff', 'touchback']).events), away),
    0,
    'kickoff',
  );
  game.play('rush', rush(away, 3), game.next.clockSecondsRemaining - 128);
  assert.equal(game.next.clockRunStopStatus, 'running');
  game.warn();
  assert.deepEqual([game.next.clockSecondsRemaining, game.next.clockRunStopStatus], [120, 'stopped']);
  const end = game.play('rush', rush(away, 3), 'rest');
  assert.deepEqual(
    end.events.slice(-2).map(event => event.eventName),
    ['endOfRegulation', 'endOfGame'],
  );
  assert.equal(end.regulationEnd, 'complete');
  assert.deepEqual([game.next.homeScore, game.next.awayScore], [3, 7]);
  return game;
}

dbTest('a regulation Game recorded through the Rulebook passes complete-Game validation and DuckDB', async () => {
  const records = playRegulationGame({ halftimeTimeout: true }).finish();
  checkGameRecords(records);
  await checkStatsRoundTrips([records]);
});

dbTest('a complete Game records boundary fouls without carrying enforcement into the next Period', async () => {
  const records = playRegulationGame({ boundaryFouls: true }).finish();
  checkGameRecords(records);
  await checkStatsRoundTrips([records]);
});

test('ordinary Plays cannot change stored timeout balances', () => {
  const records = playRegulationGame().finish();
  const states = records.states.map(state =>
    state.playId === 2 ? { ...state, homeTimeouts: state.homeTimeouts - 1 } : state,
  );
  assert.throws(
    () => checkGameRecords({ ...records, states }),
    /Timeout balances cannot change during an ordinary Play/,
  );
});

function startOvertime(overtimeToss?: Parameters<typeof createRulebook>[0]['overtimeToss']) {
  const game = new Recorder(overtimeToss);
  const kickoff = withFirstTouch(makePlayCase('kickoff', ['kickoff', 'touchback']).events);
  const rush = makePlayCase('rush', ['snap', 'run', 'tackleInbounds'], { eventYards: { 1: 10 } }).events;
  game.play('kickoff', kickoff, 0);
  game.play('rush', rush, 'rest');
  game.play('rush', rush, periodSeconds - 120);
  game.play('rush', rush, 'rest');
  game.play('kickoff', forTeam(kickoff, away), 0);
  game.play('rush', forTeam(rush, away), 'rest');
  game.play('rush', forTeam(rush, away), periodSeconds - 120);
  const tied = game.play('rush', forTeam(rush, away), 'rest');
  assert.equal(tied.regulationEnd, 'tied');

  assert.deepEqual(
    [game.next.period, game.next.clockSecondsRemaining, game.next.homeTimeouts, game.next.awayTimeouts],
    ['OT', 600, 2, 2],
  );
  game.play('kickoff', kickoff, 0);
  return { game, kickoff, rush };
}

test('overtime resets both Teams to two timeouts and rejects a third call', () => {
  const callers: string[] = [];
  const { game } = startOvertime(team => {
    callers.push(team);
    return 'home';
  });
  assert.deepEqual(callers, [away]);
  const records = { ...game.finish(), isComplete: false };
  checkGameRecords(records);
  const opening = records.states.at(-1);
  assert.ok(opening);
  assert.throws(
    () =>
      checkGameRecords({
        ...records,
        states: [...records.states.slice(0, -1), { ...opening, awayTimeouts: 1 }],
      }),
    /Overtime must start with two timeouts per Team/,
  );
  game.timeout(home);
  game.timeout(home);
  assert.deepEqual([game.next.homeTimeouts, game.next.awayTimeouts], [0, 2]);
  assert.throws(() => game.timeout(home), /Timeout is unavailable/);
});

dbTest('both Teams can score in overtime before the next touchdown wins without an extra point', async () => {
  const { game, kickoff } = startOvertime();
  const fieldGoal = makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).events;
  const openingScore = game.play('fieldGoal', fieldGoal, 5);
  assert.equal(openingScore.allowedPlayTypes.has('kickoff'), true);
  game.play('kickoff', forTeam(kickoff, away), 0, 'kickoff');
  const response = game.play('fieldGoal', forTeam(fieldGoal, away), 5);
  assert.equal(response.allowedPlayTypes.has('kickoff'), true);
  game.play('kickoff', kickoff, 0, 'kickoff');
  const touchdown = makePlayCase('rush', ['snap', 'run', 'touchdown'], {
    eventYards: { 1: game.next.yardsToGoal },
  }).events;
  const win = game.play('rush', touchdown, 8);
  assert.deepEqual([...win.allowedPlayTypes], []);
  assert.deepEqual([game.next.homeScore, game.next.awayScore, game.next.clockSecondsRemaining], [9, 3, 582]);
  assert.deepEqual(
    win.events.slice(-2).map(event => event.eventName),
    ['endOfOvertime', 'endOfGame'],
  );
  await checkStatsRoundTrips([game.finish()]);
});

dbTest('the opening touchdown offers an attempt and the answering interception finishes its return', async () => {
  const { game, kickoff } = startOvertime();
  const touchdown = makePlayCase('rush', ['snap', 'run', 'touchdown'], {
    eventYards: { 1: game.next.yardsToGoal },
  }).events;
  const firstScore = game.play('rush', touchdown, 8);
  assert.deepEqual([...firstScore.allowedPlayTypes].sort(), ['clock', 'extraPoint', 'twoPointConversion']);
  game.play(
    'extraPoint',
    makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events,
    0,
    'extraPoint',
  );
  game.play('kickoff', forTeam(kickoff, away), 0, 'kickoff');
  game.rulebook = createRulebook({
    game: caseGame,
    openingKickoff: game.plays[0],
    overtimeToss: () => {
      throw new Error('The recorded overtime Kickoff has already settled the toss');
    },
  });
  const interception = makePlayCase('interception', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]).events;
  const returned = forTeam(interception, away);
  const win = game.play(
    'pass',
    numbered([...returned, ...accepted(returned[5], 'unnecessaryRoughness', 15, home)]),
    12,
  );
  assert.deepEqual(
    win.plays.map(play => play.playType),
    ['interception', 'clock'],
  );
  assert.deepEqual(
    win.events.slice(-4).map(event => event.eventName),
    ['interceptionReturn', 'tackleInbounds', 'endOfOvertime', 'endOfGame'],
  );
  assert.deepEqual([game.next.homeScore, game.next.awayScore, game.next.clockSecondsRemaining], [7, 0, 580]);
  await checkStatsRoundTrips([game.finish()]);
});

dbTest('an answering touchdown that ties overtime keeps the deciding extra point', async () => {
  const { game, kickoff } = startOvertime();
  const touchdown = makePlayCase('rush', ['snap', 'run', 'touchdown'], { eventYards: { 1: 80 } }).events;
  game.play('rush', touchdown, 8);
  game.play(
    'extraPoint',
    makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointMissed']).events,
    0,
    'extraPoint',
  );
  game.play('kickoff', forTeam(kickoff, away), 0, 'kickoff');
  const response = game.play('rush', forTeam(touchdown, away), 8);
  assert.equal(response.allowedPlayTypes.has('extraPoint'), true);
  const win = game.play(
    'extraPoint',
    forTeam(makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events, away),
    0,
    'extraPoint',
  );
  assert.deepEqual([game.next.homeScore, game.next.awayScore], [6, 7]);
  assert.equal(win.events.at(-1)?.eventName, 'endOfGame');
  await checkStatsRoundTrips([game.finish()]);
});

dbTest('a safety by the kicking Team ends overtime on the receiving Team’s initial possession', async () => {
  const { game } = startOvertime();
  game.play('rush', makePlayCase('rush', ['snap', 'run', 'tackleInbounds'], { eventYards: { 1: -15 } }).events, 4);
  const safety = makePlayCase('pass', ['snap', 'dropback', 'sack', 'tackleInbounds', 'safety'], {
    eventYards: { 2: -5 },
  }).events;
  const win = game.play('pass', safety, 4);
  assert.deepEqual([game.next.homeScore, game.next.awayScore], [0, 2]);
  assert.deepEqual(
    win.events.slice(-2).map(event => event.eventName),
    ['endOfOvertime', 'endOfGame'],
  );
  await checkStatsRoundTrips([game.finish()]);
});

dbTest('recovering an onside kick still gives the receiving Team its opportunity', async () => {
  const { game } = startOvertime();
  game.play('fieldGoal', makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).events, 5);
  const recovered = makePlayCase('onsideKick', ['onsideKick', 'onsideKickSuccessful', 'tackleInbounds']).events;
  const win = game.play('onsideKick', recovered, 3, 'onsideKick');
  assert.deepEqual([game.next.homeScore, game.next.awayScore], [3, 0]);
  assert.deepEqual(
    win.events.slice(-2).map(event => event.eventName),
    ['endOfOvertime', 'endOfGame'],
  );
  await checkStatsRoundTrips([game.finish()]);
});

dbTest('a running overtime Clock reaches the warning and can expire between Plays in a tie', async () => {
  const { game, rush } = startOvertime();
  game.play('rush', rush, 470);
  game.warn();
  assert.equal(game.next.clockSecondsRemaining, 120);
  game.play('rush', rush, 5);
  game.expireOvertime();
  assert.deepEqual([game.next.homeScore, game.next.awayScore, game.next.clockSecondsRemaining], [0, 0, 0]);
  await checkStatsRoundTrips([game.finish()]);
});

test('Clock Plays preserve football statistics and time of possession', () => {
  const records = playRegulationGame().finish();
  const closingIds = new Set(
    records.events
      .filter(event => ['endOfQuarter', 'endOfHalf', 'endOfRegulation'].includes(event.eventName))
      .map(event => event.playId),
  );
  const withoutClock = records.plays.filter(play => !closingIds.has(play.playId));
  assert.ok(withoutClock.length < records.plays.length);
  const playIds = new Map(withoutClock.map((play, index) => [play.playId, index + 1]));
  const driveOrders = new Map<number, number>();
  const plays = withoutClock.map(play => {
    const order = play.driveNumber === null ? null : (driveOrders.get(play.driveNumber) ?? 0) + 1;
    if (play.driveNumber !== null && order !== null) driveOrders.set(play.driveNumber, order);
    return parsePlay({ ...play, playId: playIds.get(play.playId), playOrder: order });
  });
  const events = records.events.flatMap(event => {
    const playId = playIds.get(event.playId);
    return playId === undefined ? [] : [parseEvent({ ...event, playId })];
  });
  const states = records.states.flatMap(state => {
    if (state.playId === 999) return [state];
    const playId = playIds.get(state.playId);
    return playId === undefined ? [] : [parseGameState({ ...state, playId, gameStateSequence: playId })];
  });
  assert.deepEqual(
    calculateGameStats(records),
    calculateGameStats({
      ...records,
      plays,
      events,
      states,
      kickoffReceivingTeamIds: new Map(
        plays.filter(play => play.playType === 'kickoff').map(play => [play.playId, play.possessionTeamId]),
      ),
    }),
  );
});

test('enforcement after a touchdown and after an extra point passes complete-Game validation (NFLRB 14-2-3, 11-3-3)', () => {
  const game = new Recorder();
  game.play('kickoff', withFirstTouch(makePlayCase('kickoff', ['kickoff', 'touchback']).events), 0);
  // CLE runs 80 yards for a touchdown; NE's late hit is enforced on the extra point, from the 8.
  const run = makePlayCase('rush', ['snap', 'run', 'touchdown'], { eventYards: { 1: 80 } }).events;
  const last = run.at(-1);
  assert.ok(last);
  const touchdown = game.play('rush', numbered([...run, ...accepted(last, 'unnecessaryRoughness', 7, home)]), 12);
  assert.deepEqual(
    touchdown.plays.map(play => [play.playType, play.driveNumber, play.yardGain]),
    [
      ['rush', 1, 80],
      ['penalty', 1, 7],
    ],
  );
  // After the good kick NE taunts: CLE kicks off from the NE 50.
  const kick = makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events;
  const kicked = kick.at(-1);
  assert.ok(kicked);
  const taunt = [
    parseEvent({
      ...kicked,
      possessionTeamId: away,
      eventName: 'flag',
      eventDetails: 'unsportsmanlikeConduct',
      eventYards: null,
      mainPlayerId: 'pl1102',
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
    }),
    parseEvent({
      ...kicked,
      possessionTeamId: away,
      eventName: 'penaltyAccepted',
      eventDetails: 'tackOn',
      eventYards: -15,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
    }),
  ];
  const extraPoint = game.play('extraPoint', numbered([...kick, ...taunt]), 0, 'extraPoint');
  assert.equal(game.states.at(-2)?.yardsToGoal, 8);
  assert.deepEqual(
    extraPoint.plays.map(play => [play.playType, play.possessionTeamId, play.driveNumber]),
    [
      ['extraPoint', home, 1],
      ['penalty', away, null],
    ],
  );
  assert.equal(extraPoint.nextPlaySetups?.get('kickoff')?.yardsToGoal, 50);
  game.play(
    'kickoff',
    withFirstTouch(forTeam(makePlayCase('kickoff', ['kickoff', 'touchback']).events, away)),
    0,
    'kickoff',
  );
  // The Game is still in Q1, so it is checked as incomplete with no final Game State.
  checkGameRecords({ ...game.finish(), isComplete: false });
});
