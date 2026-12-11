import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parseGame, parsePlay } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { makePlayCase } from './support/play-cases.ts';

const games = ['gm0001', 'gm0002'].map(gameId =>
  parseGame({
    leagueId: 'TEST',
    scheduledGameId: gameId,
    gameId,
    seasonId: 'TEST',
    week: gameId === 'gm0001' ? 1 : 2,
    homeTeamId: 'CLE',
    awayTeamId: 'NE',
    periodSeconds: 900,
  }),
);

const input = {
  leagueId: 'TEST',
  seasonId: 'TEST',
  possessionTeamId: 'CLE',
  mainPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
  eventYards: null,
  isPlayStart: true,
  isPlayEnd: true,
  gameId: 'gm0001',
  playId: 1,
  eventId: 7,
  eventOrder: 1,
  eventName: 'possessionChange',
  eventDetails: null,
  isRecorded: true,
};

test('parses all Event fields, trimming names and preserving camelCase', () => {
  assert.deepEqual(parseEvent({ ...input, eventName: '  possessionChange\n' }), input);
  assert.equal(Object.keys(parseEvent(input)).length, 16);
  for (const eventName of ['a', 'a'.repeat(60), 'passTD', 'event2'])
    assert.equal(parseEvent({ ...input, eventName }).eventName, eventName);
  assert.equal(parseEvent({ ...input, eventId: 2147483647, eventOrder: 2147483647 }).eventId, 2147483647);
  assert.equal(parseEvent({ ...input, playId: 998 }).playId, 998);
});
test('rejects malformed Event identities, order, and names', () => {
  for (const key of ['gameId', 'playId', 'eventId', 'eventOrder', 'eventName', 'possessionTeamId'])
    for (const value of [undefined, null, {}, true])
      assert.throws(() => parseEvent({ ...input, [key]: value }), TypeError);
  for (const key of ['playId', 'eventId', 'eventOrder'])
    for (const value of [0, -1, 1.5, '1', NaN, Infinity, 2147483648])
      assert.throws(() => parseEvent({ ...input, [key]: value }), TypeError);
  for (const eventName of ['', '   ', 'Pass', 'pass_run', 'pass run', 'pass-run', '2pass', 'évent', 'a'.repeat(61)])
    assert.throws(() => parseEvent({ ...input, eventName }), TypeError);
  for (const bad of [null, [], {}, 'event', { ...input, gameId: 'gm0000' }, { ...input, playId: 999 }])
    assert.throws(() => parseEvent(bad), TypeError);
});

const fixture = makePlayCase('rush', ['snap', 'kneel']);
const play = fixture.plays[0];
const first = parseEvent({ ...fixture.events[0], eventId: 20 });
const second = parseEvent({ ...fixture.events[1], eventId: 3 });
test('validates ordered Events independently of Event identity and source row order', () => {
  checkEvents({ games, players: [], plays: [], events: [] });
  checkEvents({ games, players: fixture.players, plays: [play], events: [second, first] });
  assert.throws(() =>
    checkEvents({
      games,
      players: fixture.players,
      plays: [play],
      events: [parseEvent({ ...first, isPlayEnd: true })],
    }),
  );
  const otherPlay = parsePlay({ ...play, playId: 2, playOrder: 2 });
  const otherGame = parsePlay({ ...play, gameId: 'gm0002' });
  checkEvents({
    games,
    players: fixture.players,
    plays: [play, otherPlay, otherGame],
    events: [
      first,
      second,
      parseEvent({ ...first, playId: 2 }),
      parseEvent({ ...second, playId: 2 }),
      parseEvent({ ...first, gameId: 'gm0002' }),
      parseEvent({ ...second, gameId: 'gm0002' }),
    ],
  });
  assert.equal(first.eventId, 20);
  assert.equal(second.eventId, 3);
});
test('rejects missing Play partners, empty Plays, duplicate identities/order, and order gaps', () => {
  assert.throws(() => checkEvents({ games, players: [], plays: [], events: [first] }), /Play/);
  assert.throws(
    () => checkEvents({ games, players: fixture.players, plays: [play], events: [] }),
    /at least one Event/,
  );
  assert.throws(
    () => checkEvents({ games, players: fixture.players, plays: [play, play], events: [first] }),
    /Duplicate Play/,
  );
  assert.throws(
    () => checkEvents({ games, players: fixture.players, plays: [play], events: [first, first] }),
    /identity/,
  );
  assert.throws(
    () =>
      checkEvents({
        games,
        players: fixture.players,
        plays: [play],
        events: [first, parseEvent({ ...second, eventOrder: 1 })],
      }),
    /order/,
  );
  for (const events of [[second], [first, parseEvent({ ...second, eventOrder: 3 })]])
    assert.throws(() => checkEvents({ games, players: fixture.players, plays: [play], events }), /consecutive/);
  for (const patch of [{ gameId: 'gm0002' }, { playId: 2 }])
    assert.throws(
      () =>
        checkEvents({ games, players: fixture.players, plays: [play], events: [parseEvent({ ...input, ...patch })] }),
      /Play/,
    );
});

test('Event Yards has its own name and rejects the former Event distance field', () => {
  assert.equal(parseEvent({ ...input, eventYards: 22 }).eventYards, 22);
  assert.throws(() => parseEvent({ ...input, eventYards: undefined, yardGain: 22 }), TypeError);
});
