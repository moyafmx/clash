import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { parseEvent, parseGameState, parsePlay } from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { eventToRow, gameStateToRow, playerToRow, playToRow } from '../src/rows.ts';
import {
  buildClosingGameFixture,
  buildImplicitTurnoverFixture,
  buildOvertimeFinishFixture,
  checkClosingGameFixture,
} from './support/game-fixtures.ts';
import { insertStoredGame } from './support/stored-game.ts';

type Fixture = ReturnType<typeof buildClosingGameFixture>;
async function checkPersisted(fixture: Fixture) {
  const instance = await DuckDBInstance.create(':memory:');
  const db = await instance.connect();
  async function insert(table: string, row: Record<string, string | number | boolean | null>) {
    await db.run(
      `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
        .map(() => '?')
        .join(',')})`,
      Object.values(row),
    );
  }
  try {
    await db.run(readFileSync('sql/schema.sql', 'utf8'));
    await db.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
    );
    await insertStoredGame(db, fixture.game);
    for (const p of fixture.players) await insert('dim_players', { ...playerToRow(p) });
    for (const p of fixture.plays) await insert('fact_plays', { ...playToRow(p) });
    for (const s of fixture.states) await insert('fact_game_states', { ...gameStateToRow(s) });
    for (const e of fixture.events) await insert('fact_events', { ...eventToRow(e) });
    await checkStoredDatabase(db, calculateGameStats);
    const stored = (await db.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')).getRowObjectsJson();
    assert.deepEqual(JSON.parse(JSON.stringify(stored)), fixture.states.map(gameStateToRow));
  } finally {
    db.closeSync();
    instance.closeSync();
  }
}

test('fixtures and stored Games share the same complete-record acceptance contract', async () => {
  for (const fixture of [
    buildOvertimeFinishFixture(),
    buildClosingGameFixture(),
    buildClosingGameFixture({ conversion: 'twoPointConversion' }),
    buildImplicitTurnoverFixture(),
    buildImplicitTurnoverFixture({ missedFieldGoal: true }),
  ]) {
    checkGameRecords(fixture);
    checkClosingGameFixture(fixture);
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
    assert.throws(() => checkClosingGameFixture(fixture));
    await assert.rejects(checkPersisted(fixture));
  }
});

test('OT completion preserves six elapsed seconds and rejects invented time or a running ending', async () => {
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

test('single OT rejects reentry and resetting its Clock in TypeScript and SQL', async () => {
  const reentry = buildClosingGameFixture();
  reentry.states = reentry.states.map(s => parseGameState({ ...s, period: s.playId === 2 ? 'Q4' : 'OT' }));
  assert.throws(() => checkGameRecords(reentry), /one OT/);
  await assert.rejects(checkPersisted(reentry), /second_overtime_period/);
  const reset = buildClosingGameFixture();
  reset.states = reset.states.map(s =>
    parseGameState({ ...s, period: 'OT', ...(s.playId === 4 ? { clockSecondsRemaining: 600 } : {}) }),
  );
  assert.throws(() => checkGameRecords(reset), /Clock continuity/);
  await assert.rejects(checkPersisted(reset), /overtime_clock_reset/);
});
