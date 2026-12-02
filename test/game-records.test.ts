import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { parseEvent, parseGameState, parsePlay } from '../src/model.ts';
import { eventToRow, gameStateToRow, gameToRow, playerToRow, playToRow } from '../src/rows.ts';
import {
  buildClosingGameFixture,
  buildImplicitTurnoverFixture,
  checkClosingGameFixture,
} from './support/game-fixtures.ts';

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
    await db.run(readFileSync('database/schema.sql', 'utf8'));
    await db.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
    );
    await insert('dim_games', { ...gameToRow(fixture.game) });
    for (const p of fixture.players) await insert('dim_players', { ...playerToRow(p) });
    for (const p of fixture.plays) await insert('fact_plays', { ...playToRow(p) });
    for (const s of fixture.states) await insert('fact_game_states', { ...gameStateToRow(s) });
    for (const e of fixture.events) await insert('fact_events', { ...eventToRow(e) });
    await checkStoredDatabase(db);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
}

test('fixtures and stored Games share the same complete-record acceptance contract', async () => {
  for (const fixture of [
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
