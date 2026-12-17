import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { parseGameState, parsePlay } from '../src/football-entities.ts';
import { TYPESCRIPT_CALCULATORS } from '../src/game-stats.ts';
import { eventToRow, parseGameStateRow, playToRow } from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { buildClosingGameFixture, buildUntimedConversionFixture, completeFixture } from './support/game-fixtures.ts';
import { insertUncheckedGameRecords, insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

test('either conversion at zero follows its expiring touchdown in every Period', () => {
  for (const conversion of ['extraPoint', 'twoPointConversion'] as const) {
    for (const period of ['Q1', 'Q2', 'Q3', 'Q4', 'OT'] as const) {
      const fixture = buildUntimedConversionFixture({ conversion, period });
      assert.equal(fixture.plays[1].playDurationSeconds, 0);
      assert.equal(fixture.plays[1].clockRunStopAfterPlay, 'expired');
      assert.equal(fixture.states[1].clockSecondsRemaining, 0);
      assert.equal(fixture.states[1].clockRunStopStatus, 'expired');
      completeFixture(fixture);
    }
  }
});

test('conversions preserve positive stopped time and reject timed, running, or deferred attempts', () => {
  for (const conversion of ['extraPoint', 'twoPointConversion'] as const) {
    const valid = buildClosingGameFixture({ conversion });
    assert.equal(valid.plays[2].playDurationSeconds, 0);
    assert.equal(valid.states[2].clockSecondsRemaining, 15);
    completeFixture(valid);
    for (const patch of [{ playDurationSeconds: 1 }, { clockRunStopAfterPlay: 'running' }]) {
      const fixture = buildClosingGameFixture({ conversion });
      fixture.plays[2] = parsePlay({ ...fixture.plays[2], ...patch });
      assert.throws(() => completeFixture(fixture));
    }
    const running = buildClosingGameFixture({ conversion });
    running.states[2] = parseGameState({ ...running.states[2], clockRunStopStatus: 'running' });
    assert.throws(() => completeFixture(running));
    const deferred = buildUntimedConversionFixture({ conversion });
    deferred.states[1] = parseGameState({
      ...deferred.states[1],
      period: 'Q2',
      clockSecondsRemaining: 900,
      clockRunStopStatus: 'stopped',
    });
    deferred.plays[1] = parsePlay({ ...deferred.plays[1], clockRunStopAfterPlay: 'stopped' });
    assert.throws(() => completeFixture(deferred), /same Period/);
  }
});

test('zero-clock rows parse without weakening complete-record eligibility', () => {
  const fixture = buildUntimedConversionFixture();
  assert.equal(parseGameState(fixture.states[1]).clockSecondsRemaining, 0);
  for (const patch of [
    { clockRunStopStatus: 'stopped' },
    { clockRunStopStatus: 'running' },
    { clockSecondsRemaining: 1 },
  ])
    assert.throws(() => parseGameState({ ...fixture.states[1], ...patch }));
  fixture.states[0] = parseGameState({ ...fixture.states[0], clockSecondsRemaining: 0, clockRunStopStatus: 'expired' });
  fixture.plays[0] = parsePlay({ ...fixture.plays[0], playDurationSeconds: 0 });
  assert.throws(() => completeFixture(fixture));
});

test('a conversion at expiry precedes normal play in the next Period', () => {
  const fixture = buildClosingGameFixture();
  fixture.plays[1] = parsePlay({ ...fixture.plays[1], playDurationSeconds: 25, clockRunStopAfterPlay: 'expired' });
  fixture.plays[2] = parsePlay({ ...fixture.plays[2], clockRunStopAfterPlay: 'expired' });
  fixture.states = fixture.states.map(s =>
    parseGameState({
      ...s,
      period: s.playId >= 4 ? 'Q2' : 'Q1',
      ...(s.playId === 3 ? { clockSecondsRemaining: 0, clockRunStopStatus: 'expired' } : {}),
    }),
  );
  completeFixture(fixture);
});

test('Rulebook-decided completion can omit a final Conversion regardless of the score', () => {
  for (const awayScore of [3, 9]) {
    const fixture = buildUntimedConversionFixture({ period: 'Q4' });
    fixture.plays = fixture.plays.slice(0, 1);
    fixture.events = fixture.events.filter(e => e.playId === 1);
    fixture.outcomes = fixture.outcomes.slice(0, 1);
    fixture.states = fixture.states
      .filter(s => s.playId !== 2)
      .map(s => parseGameState({ ...s, homeScore: s.playId === 999 ? 6 : 0, awayScore }));
    completeFixture(fixture);
  }
});

dbTest('DuckDB round trips zero-clock conversions and audits their eligibility in every Period', async () => {
  for (const conversion of ['extraPoint', 'twoPointConversion'] as const) {
    for (const period of ['Q1', 'Q2', 'Q3', 'Q4', 'OT'] as const) {
      const fixture = buildUntimedConversionFixture({ conversion, period });
      await withTestDatabase(async db => {
        await insertUncheckedGameRecords(db, fixture);
        await checkStoredDatabase(db, TYPESCRIPT_CALCULATORS);
        const rows = (await db.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')).getRowObjectsJson();
        const decoded: unknown[] = JSON.parse(JSON.stringify(rows));
        assert.deepEqual(decoded.map(parseGameStateRow), fixture.states);
        await assert.rejects(
          db.run("UPDATE fact_game_states SET clock_run_stop_status='stopped' WHERE play_id=2"),
          /Constraint/,
        );
        await db.run('UPDATE fact_game_states SET period=? WHERE play_id=2', [period === 'Q1' ? 'Q2' : 'Q1']);
        await assert.rejects(
          checkStoredDatabase(db, TYPESCRIPT_CALCULATORS),
          /same Period|final_clock_mismatch|second_overtime_period/,
        );
        await db.run('UPDATE fact_game_states SET period=? WHERE play_id=2', [period]);
        async function replacePlays(values: typeof fixture.plays) {
          await db.run('DELETE FROM fact_events');
          await db.run('DELETE FROM fact_plays');
          await insertUncheckedRows(
            db,
            'fact_plays',
            values.map(p => ({ ...playToRow(p) })),
          );
          await insertUncheckedRows(
            db,
            'fact_events',
            fixture.events.map(e => ({ ...eventToRow(e) })),
          );
        }
        await replacePlays(fixture.plays.map(p => (p.playId === 2 ? parsePlay({ ...p, playDurationSeconds: 1 }) : p)));
        await assert.rejects(checkStoredDatabase(db, TYPESCRIPT_CALCULATORS), /Clock|Conversion/);
        await replacePlays(fixture.plays);
        await db.run(
          "UPDATE fact_game_states SET clock_seconds_remaining=0, clock_run_stop_status='expired' WHERE play_id=1",
        );
        await replacePlays(fixture.plays.map(p => (p.playId === 1 ? parsePlay({ ...p, playDurationSeconds: 0 }) : p)));
        await assert.rejects(checkStoredDatabase(db, TYPESCRIPT_CALCULATORS), /Clock/);
      });
    }
  }
});
