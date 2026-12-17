import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { parseEvent, parseGameState, parsePlay, parsePlayerInjury } from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { calculateGameStats, TYPESCRIPT_CALCULATORS } from '../src/game-stats.ts';
import { injuryTypes } from '../src/injuries.ts';
import { foulNames } from '../src/penalties.ts';
import { gameStateToRow } from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildClosingGameFixture,
  buildImplicitTurnoverFixture,
  buildOvertimeFinishFixture,
  buildTurnoverSplitFixture,
  completeFixture,
} from './support/game-fixtures.ts';
import { insertUncheckedGameRecords, withTestDatabase } from './support/stored-game.ts';

type Fixture = ReturnType<typeof buildClosingGameFixture>;
async function checkPersisted(fixture: Fixture) {
  await withTestDatabase(async db => {
    await insertUncheckedGameRecords(db, fixture);
    await checkStoredDatabase(db, TYPESCRIPT_CALCULATORS);
    const stored = (await db.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')).getRowObjectsJson();
    assert.deepEqual(JSON.parse(JSON.stringify(stored)), fixture.states.map(gameStateToRow));
  });
}

dbTest('fixtures and stored Games share the same complete-record acceptance contract', async () => {
  for (const fixture of [
    buildOvertimeFinishFixture(),
    buildClosingGameFixture(),
    buildClosingGameFixture({ conversion: 'twoPointConversion' }),
    buildImplicitTurnoverFixture(),
    buildImplicitTurnoverFixture({ missedFieldGoal: true }),
  ]) {
    checkGameRecords(fixture);
    completeFixture(fixture);
    await checkPersisted(fixture);
  }
  const corruptions: Array<(fixture: Fixture) => void> = [
    f => {
      f.states = f.states.map(s =>
        s.playId === 999 ? parseGameState({ ...s, possessionTeamId: f.game.homeTeamId }) : s,
      );
    },
    f => {
      f.plays = f.plays.map(p =>
        p.playId === 5 ? parsePlay({ ...p, playDurationSeconds: 5, clockRunStopAfterPlay: 'stopped' }) : p,
      );
    },
    f => {
      f.states = f.states.map(s => (s.playId === 2 ? parseGameState({ ...s, clockSecondsRemaining: 24 }) : s));
    },
    f => {
      f.states = f.states.map(s => (s.playId === 5 ? parseGameState({ ...s, clockSecondsRemaining: 11 }) : s));
      f.plays = f.plays.map(p => (p.playId === 5 ? parsePlay({ ...p, playDurationSeconds: 11 }) : p));
    },
    f => {
      f.plays = f.plays.map(p => (p.playId === 2 ? parsePlay({ ...p, playOrder: 3 }) : p));
    },
    f => {
      f.states = f.states.filter(s => s.playId !== 3);
    },
    f => {
      f.events = f.events.map(e =>
        e.playId === 1 && e.eventName === 'kickoff'
          ? parseEvent({ ...e, relatedPlayerId: null, relatedPlayerTeamId: null })
          : e,
      );
    },
  ];
  for (const corrupt of corruptions) {
    // Start with a validated fixture, then deliberately corrupt boundary input.
    const fixture = buildClosingGameFixture();
    corrupt(fixture);
    assert.throws(() => checkGameRecords(fixture));
    assert.throws(() => completeFixture(fixture));
    await assert.rejects(checkPersisted(fixture));
  }
});

test('completed Game stats accept shuffled records and reject invalid Play links', () => {
  const fixture = buildTurnoverSplitFixture();
  const shuffled = {
    ...fixture,
    plays: [...fixture.plays].reverse(),
    states: [...fixture.states].reverse(),
    events: [...fixture.events].reverse(),
  };
  const timeline = checkGameRecords(shuffled);
  assert.deepEqual(
    timeline.states.map(state => state.playId),
    [1, 2, 999],
  );
  assert.deepEqual(
    timeline.plays.map(({ play, initialState, followingState, continuation, startClock, endClock, events }) => ({
      playId: play.playId,
      initialState: initialState.playId,
      followingState: followingState?.playId,
      continuation,
      startClock,
      endClock,
      eventOrders: events.map(event => event.eventOrder),
    })),
    [
      {
        playId: 1,
        initialState: 1,
        followingState: 2,
        continuation: false,
        startClock: 8,
        endClock: 3,
        eventOrders: [1, 2, 3, 4, 5],
      },
      {
        playId: 2,
        initialState: 2,
        followingState: 999,
        continuation: true,
        startClock: 3,
        endClock: 0,
        eventOrders: [1, 2, 3, 4, 5],
      },
    ],
  );
  assert.equal(timeline.plays[1].initialState.clockSecondsRemaining, 8);
  const partial = checkGameRecords({
    ...fixture,
    isComplete: false,
    states: fixture.states.filter(state => state.playId !== 999),
  });
  assert.equal(partial.plays.at(-1)?.followingState, undefined);
  assert.deepEqual(calculateGameStats(shuffled), calculateGameStats(fixture));
  for (const bad of [
    { ...fixture, plays: [...fixture.plays, fixture.plays[0]] },
    { ...fixture, states: fixture.states.slice(1) },
    { ...fixture, states: [...fixture.states, fixture.states[0]] },
    { ...fixture, events: fixture.events.filter(event => event.playId !== fixture.plays[0].playId) },
    { ...fixture, events: [...fixture.events, fixture.events[0]] },
    { ...fixture, plays: fixture.plays.map((play, i) => (i === 0 ? parsePlay({ ...play, gameId: 'gm9999' }) : play)) },
    {
      ...fixture,
      states: fixture.states.map((state, i) => (i === 0 ? parseGameState({ ...state, gameId: 'gm9999' }) : state)),
    },
    {
      ...fixture,
      events: fixture.events.map((event, index) => (index === 0 ? parseEvent({ ...event, gameId: 'gm9999' }) : event)),
    },
  ]) {
    assert.throws(() => checkGameRecords(bad), RangeError);
    assert.throws(() => calculateGameStats(bad), RangeError);
  }
});

dbTest('OT completion preserves six elapsed seconds and rejects invented time or a running ending', async () => {
  const fixture = buildOvertimeFinishFixture();
  assert.equal(fixture.plays[0].playDurationSeconds, 6);
  assert.equal(fixture.states[0].clockSecondsRemaining, 407);
  assert.equal(fixture.states[1].clockSecondsRemaining, 401);
  await checkPersisted(fixture);
  for (const remaining of [400, 402, 407]) {
    const bad = buildOvertimeFinishFixture();
    bad.states[1] = parseGameState({ ...bad.states[1], clockSecondsRemaining: remaining });
    assert.throws(() => checkGameRecords(bad), /Final Clock/);
    await assert.rejects(checkPersisted(bad), /final_clock_mismatch/);
  }
  const running = buildOvertimeFinishFixture();
  running.plays[0] = parsePlay({ ...running.plays[0], clockRunStopAfterPlay: 'running' });
  assert.throws(() => checkGameRecords(running), /Final Clock/);
  await assert.rejects(checkPersisted(running), /final_clock_mismatch/);
});

dbTest('single OT rejects reentry and resetting its Clock in TypeScript and SQL', async () => {
  const reentry = buildClosingGameFixture();
  reentry.states = reentry.states.map(s =>
    parseGameState({ ...s, period: s.playId === 2 ? 'Q4' : 'OT', homeTimeouts: 2, awayTimeouts: 2 }),
  );
  assert.throws(() => checkGameRecords(reentry), /one OT/);
  await assert.rejects(checkPersisted(reentry), /second_overtime_period/);
  const reset = buildClosingGameFixture();
  reset.states = reset.states.map(s =>
    parseGameState({
      ...s,
      period: 'OT',
      homeTimeouts: 2,
      awayTimeouts: 2,
      ...(s.playId === 4 ? { clockSecondsRemaining: 600 } : {}),
    }),
  );
  assert.throws(() => checkGameRecords(reset), /Clock continuity/);
  await assert.rejects(checkPersisted(reset), /overtime_clock_reset/);
});

/** The fixture with an injury Event appended to Play 5's Events, where NE has possession. */
function withInjury(players: { mainPlayerId: string | null; relatedPlayerId: string | null }, last = true): Fixture {
  const fixture = buildClosingGameFixture();
  const own = fixture.events.filter(event => event.playId === 5);
  const end = own.at(-1);
  assert.ok(end);
  const injury = parseEvent({
    ...end,
    eventId: own.length + 1,
    eventOrder: own.length + 1,
    eventName: 'injury',
    eventDetails: 'Knee',
    eventYards: null,
    isPlayStart: false,
    isPlayEnd: true,
    relatedPlayerTeamId: players.relatedPlayerId === null ? null : 'CLE',
    ...players,
  });
  const events = fixture.events.map(event => (event === end ? parseEvent({ ...event, isPlayEnd: false }) : event));
  const hurt = fixture.players.find(player => player.playerId === (injury.mainPlayerId ?? injury.relatedPlayerId));
  // Every injury Event has its Player injury: here out for the next two Weeks.
  const injuries = hurt
    ? [
        parsePlayerInjury({
          ...fixture.game,
          playId: injury.playId,
          teamId: hurt.teamId,
          playerId: hurt.playerId,
          injuryType: injury.eventDetails,
          injuryWeekStart: fixture.game.week,
          injuryWeekEnd: fixture.game.week + 2,
          totalInjuryWeeks: 2,
        }),
      ]
    : [];
  if (!last) {
    // The injury moves ahead of the tackle that ends the Play.
    const swapped = events.map(event =>
      event.playId === 5 && event.eventOrder === own.length
        ? parseEvent({ ...event, eventOrder: own.length + 1, eventId: own.length + 1, isPlayEnd: true })
        : event,
    );
    return {
      ...fixture,
      events: [...swapped, parseEvent({ ...injury, eventOrder: own.length, eventId: own.length, isPlayEnd: false })],
      injuries,
    };
  }
  return { ...fixture, events: [...events, injury], injuries };
}

test('an injury Event at the end of a Play passes validation and changes nothing else', () => {
  const plain = checkGameRecords(buildClosingGameFixture());
  const hurtDefender = withInjury({ mainPlayerId: null, relatedPlayerId: 'pl1006' });
  const hurtCarrier = withInjury({ mainPlayerId: 'pl1100', relatedPlayerId: null });
  for (const fixture of [hurtDefender, hurtCarrier]) {
    const timeline = checkGameRecords(fixture);
    assert.deepEqual(
      timeline.plays.map(entry => entry.endClock),
      plain.plays.map(entry => entry.endClock),
    );
    assert.deepEqual(calculateGameStats(fixture), calculateGameStats(buildClosingGameFixture()));
  }
});

test('an injury Event must end its Play and name one Player on his own side', () => {
  assert.throws(() => checkGameRecords(withInjury({ mainPlayerId: null, relatedPlayerId: 'pl1006' }, false)), /injury/);
  assert.throws(() => checkGameRecords(withInjury({ mainPlayerId: 'pl1006', relatedPlayerId: null })), RangeError);
  assert.throws(() => withInjury({ mainPlayerId: 'pl1100', relatedPlayerId: 'pl1006' }), TypeError);
  assert.throws(() => withInjury({ mainPlayerId: null, relatedPlayerId: null }), TypeError);
  assert.throws(
    () =>
      parseEvent({
        ...withInjury({ mainPlayerId: 'pl1100', relatedPlayerId: null }).events.at(-1),
        eventDetails: 'Elbow',
      }),
    TypeError,
  );
});

test('the schema allows exactly the fouls, and names no Player for the Team fouls', () => {
  const schema = readFileSync('sql/schema.sql', 'utf8');
  for (const [pattern, fouls] of [
    [
      /WHEN event_name = 'flag' THEN\s+event_details IS NOT NULL AND event_details IN \(([^)]*)\)/,
      Object.keys(foulNames),
    ],
    [
      /WHEN event_name <> 'flag' THEN TRUE\s+WHEN event_details IN \(([^)]*)\) THEN\s+main_player_id IS NULL/,
      Object.entries(foulNames).flatMap(([foul, side]) => (side === 'player' ? [] : [foul])),
    ],
  ] as const) {
    const list = pattern.exec(schema)?.[1];
    assert.ok(list, String(pattern));
    assert.deepEqual(
      [...list.matchAll(/'([^']*)'/g)].map(match => match[1]),
      fouls,
    );
  }
});

dbTest('a stored injury Event passes the schema, validation SQL, and stats SQL', async () => {
  await checkPersisted(withInjury({ mainPlayerId: null, relatedPlayerId: 'pl1006' }));
});

test('the schema allows exactly the injury types, in injury Events and Player injuries', () => {
  const schema = readFileSync('sql/schema.sql', 'utf8');
  for (const pattern of [
    /WHEN event_name = 'injury' THEN\s+event_details IS NOT NULL AND event_details IN \(([^)]*)\)/,
    /injury_type varchar\(\d+\) NOT NULL CHECK \(injury_type IN \(([^)]*)\)\)/,
  ]) {
    const list = pattern.exec(schema)?.[1];
    assert.ok(list, String(pattern));
    assert.deepEqual(
      [...list.matchAll(/'([^']*)'/g)].map(match => match[1]),
      Object.keys(injuryTypes),
    );
  }
});
