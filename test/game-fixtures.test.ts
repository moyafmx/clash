import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseGameState } from '../src/football-entities.ts';
import { buildClosingGameFixture, checkClosingGameFixture } from './support/game-fixtures.ts';

test('shared examples validate both conversion variants and return independent data', () => {
  for (const fixture of [buildClosingGameFixture(), buildClosingGameFixture({ conversion: 'twoPointConversion' })])
    checkClosingGameFixture(fixture);
  const first = buildClosingGameFixture();
  first.states[0].homeScore = 50;
  assert.equal(buildClosingGameFixture().states[0].homeScore, 0);
});
test('rejects a final state reached without the last Play expiring the Clock', () => {
  const fixture = buildClosingGameFixture();
  // Each individual record is valid, but the last Play leaves five seconds.
  fixture.plays = fixture.plays.map(play =>
    play.playId === 5 ? { ...play, playDurationSeconds: 5, clockRunStopAfterPlay: 'stopped' } : play,
  );
  assert.throws(() => checkClosingGameFixture(fixture), /final Clock/i);
});
test('rejects a stopped Clock losing time between consecutive Plays', () => {
  const fixture = buildClosingGameFixture();
  fixture.states = fixture.states.map(state =>
    state.playId === 2 ? parseGameState({ ...state, clockSecondsRemaining: 24 }) : state,
  );
  assert.throws(() => checkClosingGameFixture(fixture), /Clock/i);
});
test('rejects a conversion without its touchdown and missing state partners', () => {
  const fixture = buildClosingGameFixture();
  fixture.outcomes = fixture.outcomes.map(outcome => ({ ...outcome, touchdownTeamId: null }));
  assert.throws(() => checkClosingGameFixture(fixture), /conversion/i);
  const missing = buildClosingGameFixture();
  missing.states = missing.states.filter(state => state.playId !== 3);
  assert.throws(() => checkClosingGameFixture(missing), /Initial Game State/);
});

test('complete gameplay examples include Events for every Play and validate missing partners', () => {
  const fixture = buildClosingGameFixture();
  assert.ok(fixture.events.length >= fixture.plays.length);
  assert.notEqual(fixture.events[0].eventId, fixture.events[0].eventOrder);
  const missing = { ...fixture, events: fixture.events.filter(event => event.playId !== 3) };
  assert.throws(() => checkClosingGameFixture(missing), /at least one Event/);
});
