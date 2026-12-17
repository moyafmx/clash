import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { parseEventRow, parsePlayRow } from '../src/rows.ts';
import { adjudicatePlay, createRulebook } from '../src/rulebook.ts';
import { dbTest } from './support/db-test.ts';
import { buildKickoffTouchbackFixture, fixtureSidelineStats } from './support/game-fixtures.ts';
import { withStoredGame } from './support/stored-game.ts';

const fixture = buildKickoffTouchbackFixture();
const [kickoff, touchback] = fixture.events.map(({ gameId, leagueId, seasonId, playId, ...event }) => event);
const [initialState] = fixture.states;
const input = {
  initialState,
  lastUsedPlayId: 0,
  startingPlayType: 'kickoff',
  elapsedClockSeconds: 0,
} satisfies Omit<Parameters<typeof adjudicatePlay>[0], 'events'>;

function touchbackEvents(eventDetails: 'landingZone' | null, kickTravel = kickoff.eventYards) {
  return [
    { ...kickoff, eventYards: kickTravel },
    {
      ...kickoff,
      eventId: 21,
      eventOrder: 2,
      eventName: 'kickFirstTouch',
      eventDetails,
      eventYards: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      isPlayStart: false,
    },
    { ...touchback, eventOrder: 3 },
  ];
}

for (const [eventDetails, yardsToGoal] of [
  [null, 65],
  ['landingZone', 80],
] as const) {
  dbTest(`Rulebook adjudicates opening Kickoff touchback with first touch ${eventDetails}`, async () => {
    const events = touchbackEvents(eventDetails);
    const rulebook = createRulebook({ game: fixture.game, toss: () => 'home' });
    const result = rulebook.adjudicatePlay({ ...input, initialState: rulebook.openingSetup.initialState, events });
    assert.deepEqual(result.plays, fixture.plays);
    assert.deepEqual(
      result.events.map(event => event.playId),
      [1, 1, 1],
    );
    assert.equal(result.events[1]?.eventDetails, eventDetails);
    assert.equal(result.resultingState.down, 1);
    assert.equal(result.resultingState.yardsToDown, 10);
    assert.equal(result.resultingState.yardsToGoal, yardsToGoal);
    assert.equal(result.resultingState.possessionTeamId, initialState.possessionTeamId);
    assert.equal(result.resultingState.clockSecondsRemaining, 900);
    assert.equal(result.resultingState.clockRunStopStatus, 'stopped');
    assert.equal('playId' in result.resultingState, false);
    assert.equal('gameStateSequence' in result.resultingState, false);
    assert.deepEqual(result.allowedPlayTypes, new Set(['rush', 'pass', 'punt', 'fieldGoal', 'clock']));
    const records = { ...fixture, ...result };
    await withStoredGame({ ...records, sidelineStats: fixtureSidelineStats(records), injuries: [] }, async db => {
      const rows = (await db.runAndReadAll('SELECT * FROM fact_events ORDER BY event_order')).getRowObjectsJson();
      assert.deepEqual(rows.map(parseEventRow), result.events);
    });
  });
}

test('Rulebook deducts recorded Clock time for landing-zone contact before a touchback', () => {
  const result = adjudicatePlay({
    ...input,
    elapsedClockSeconds: 2,
    events: touchbackEvents('landingZone'),
  });
  assert.equal(result.plays[0]?.playDurationSeconds, 2);
  assert.equal(result.resultingState.clockSecondsRemaining, 898);
  assert.equal(result.resultingState.clockRunStopStatus, 'stopped');
});

test('Rulebook rejects a Kickoff missing explicit first-touch information', () => {
  assert.throws(() => adjudicatePlay({ ...input, events: fixture.events }), /kickFirstTouch/);
});

test('the Rulebook tosses once and sets up the first Kickoff for the selected Team', () => {
  let tosses = 0;
  const rulebook = createRulebook({
    game: fixture.game,
    toss: () => {
      tosses++;
      return 'away';
    },
  });
  assert.equal(rulebook.openingSetup.initialState.possessionTeamId, fixture.game.awayTeamId);
  assert.equal(rulebook.openingSetup.initialState.clockSecondsRemaining, 900);
  assert.equal(rulebook.openingSetup.initialState.clockRunStopStatus, 'stopped');
  assert.equal(rulebook.openingSetup.initialState.yardsToGoal, 35);
  assert.equal(rulebook.openingSetup.initialState.homeTimeouts, 3);
  assert.equal(rulebook.openingSetup.initialState.awayTimeouts, 3);
  assert.equal(rulebook.openingSetup.initialState.down, null);
  assert.equal(rulebook.openingSetup.lastUsedPlayId, 0);
  assert.deepEqual(rulebook.openingSetup.allowedPlayTypes, new Set(['kickoff']));
  assert.equal(tosses, 1);
});

dbTest('reloading a Game restores the opening receiver from a historical Kickoff record', async () => {
  await withStoredGame(fixture, async db => {
    const [row] = (await db.runAndReadAll('SELECT * FROM fact_plays WHERE play_id = 1')).getRowObjectsJson();
    const rulebook = createRulebook({
      game: fixture.game,
      openingKickoff: parsePlayRow(row),
      toss: () => {
        throw new Error('A recorded Kickoff already establishes the receiver');
      },
    });
    assert.equal(rulebook.openingSetup.initialState.possessionTeamId, fixture.game.homeTeamId);
  });
});

for (const { origin, detail, elapsed, award } of [
  { origin: 35, detail: null, elapsed: 0, award: 35 },
  { origin: 35, detail: 'landingZone', elapsed: 2, award: 20 },
  { origin: 50, detail: null, elapsed: 0, award: 20 },
  { origin: 50, detail: 'landingZone', elapsed: 2, award: 20 },
  { origin: 20, detail: null, elapsed: 0, award: 35 },
  { origin: 20, detail: 'landingZone', elapsed: 2, award: 20 },
] as const) {
  test(`Rulebook adjudicates a later Kickoff from the ${origin} with first touch ${detail}`, () => {
    const rulebook = createRulebook({ game: fixture.game, openingKickoff: fixture.plays[0] });
    const result = rulebook.adjudicatePlay({
      ...input,
      initialState: { ...initialState, period: 'Q3', clockSecondsRemaining: 612, yardsToGoal: origin },
      lastUsedPlayId: 61,
      elapsedClockSeconds: elapsed,
      events: touchbackEvents(detail, origin - 100),
    });

    assert.deepEqual(
      result.plays.map(play => [play.playId, play.playDurationSeconds]),
      [[62, elapsed]],
    );
    assert.deepEqual(
      result.events.map(event => event.playId),
      [62, 62, 62],
    );
    assert.equal(result.resultingState.possessionTeamId, fixture.game.homeTeamId);
    assert.equal(result.resultingState.yardsToGoal, 100 - award);
    assert.equal(result.resultingState.down, 1);
    assert.equal(result.resultingState.yardsToDown, 10);
    assert.equal(result.resultingState.clockSecondsRemaining, 612 - elapsed);
    assert.equal(result.resultingState.clockRunStopStatus, 'stopped');
    assert.deepEqual(result.allowedPlayTypes, new Set(['rush', 'pass', 'punt', 'fieldGoal', 'clock']));
  });
}

test('new and stored Kickoffs reject a touchback that carries Event Yards for the same reason', () => {
  const malformed = touchbackEvents(null).map(event =>
    parseEvent({
      ...event,
      gameId: initialState.gameId,
      leagueId: initialState.leagueId,
      seasonId: initialState.seasonId,
      playId: 1,
      eventYards: event.eventName === 'touchback' ? 1 : event.eventYards,
    }),
  );
  const fault = /Touchback must name the kicker and have null Event Yards/;
  assert.throws(() => adjudicatePlay({ ...input, events: malformed }), fault);
  assert.throws(() => checkEvents({ ...fixture, games: [fixture.game], events: malformed }), fault);
});
