import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import type { PlayType } from '../src/model.ts';
import { parseGame } from '../src/model.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parseEventRow,
  parseGameStateRow,
  parsePlayRow,
  playerToRow,
  playToRow,
} from '../src/rows.ts';
import { buildImplicitTurnoverFixture, buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers, documentedBranches } from './support/play-cases.ts';

test('every confirmed branch survives real DuckDB and JSON and the stored audit enforces football rules', async () => {
  const instance = await DuckDBInstance.create(':memory:');
  const db = await instance.connect();
  const expectedPlays = [];
  const expectedEvents = [];
  const insert = async (table: string, row: Record<string, string | number | boolean | null>) => {
    await db.run(
      `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
        .map(() => '?')
        .join(',')})`,
      Object.values(row),
    );
  };
  try {
    await db.run(readFileSync('database/schema.sql', 'utf8'));
    await db.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
    );
    for (const p of casePlayers) await insert('dim_players', { ...playerToRow(p) });
    let count = 0;
    const types: PlayType[] = [
      'kickoff',
      'rush',
      'pass',
      'punt',
      'extraPoint',
      'fieldGoal',
      'twoPointConversion',
      'onsideKick',
    ];
    for (const type of types)
      for (const branch of documentedBranches(type)) {
        const game = parseGame({
          ...caseGame,
          gameId: `gm${String(++count).padStart(4, '0')}`,
          seasonId: `CASE${count}`,
        });
        const fixture = buildPlayTypeGameFixture({ game, playType: type, branch });
        await insert('dim_games', { ...gameToRow(game) });
        for (const play of fixture.plays) {
          await insert('fact_plays', { ...playToRow(play) });
          expectedPlays.push(play);
        }
        for (const event of fixture.events) {
          await insert('fact_events', { ...eventToRow(event) });
          expectedEvents.push(event);
        }
        for (const state of fixture.states) await insert('fact_game_states', { ...gameStateToRow(state) });
      }
    assert.equal(count, 160);
    const rows = (await db.runAndReadAll('SELECT * FROM fact_plays ORDER BY game_id,play_id')).getRowObjectsJson();
    const eventRows = (
      await db.runAndReadAll('SELECT * FROM fact_events ORDER BY game_id,play_id,event_order')
    ).getRowObjectsJson();
    const decodedPlays: unknown[] = JSON.parse(JSON.stringify(rows));
    const decodedEvents: unknown[] = JSON.parse(JSON.stringify(eventRows));
    assert.deepEqual(decodedPlays.map(parsePlayRow), expectedPlays);
    assert.deepEqual(decodedEvents.map(parseEventRow), expectedEvents);
    await checkStoredDatabase(db);
    await db.run("UPDATE fact_game_states SET possession_team_id='NE' WHERE game_id='gm0001' AND play_id=999");
    await assert.rejects(checkStoredDatabase(db), /final.*possession/i);
    await db.run("UPDATE fact_game_states SET possession_team_id='CLE' WHERE game_id='gm0001' AND play_id=999");
    await db.run('BEGIN TRANSACTION');
    await db.run("INSERT INTO dim_games VALUES ('gm0162','CLOCK',1,'CLE','NE')");
    await insert('fact_plays', {
      ...playToRow(expectedPlays[0]),
      game_id: 'gm0162',
      play_duration_seconds: 25,
      clock_run_stop_after_play: 'stopped',
    });
    for (const e of expectedEvents.filter(e => e.gameId === 'gm0001'))
      await insert('fact_events', { ...eventToRow(e), game_id: 'gm0162' });
    for (const state of (
      await db.runAndReadAll("SELECT * FROM fact_game_states WHERE game_id='gm0001'")
    ).getRowObjectsJson())
      await insert('fact_game_states', { ...gameStateToRow(parseGameStateRow(state)), game_id: 'gm0162' });
    await assert.rejects(checkStoredDatabase(db), /final.*Clock/i);
    await db.run('ROLLBACK');
    await db.run("UPDATE fact_events SET event_name='notAFootballEvent' WHERE game_id='gm0001' AND event_order=1");
    await assert.rejects(checkStoredDatabase(db), /kickoff|Expected/);
    await db.run("UPDATE fact_events SET event_name='kickoff' WHERE game_id='gm0001' AND event_order=1");
    await db.run("INSERT INTO dim_games VALUES ('gm0161','BAD',1,'CLE','NE')");
    await insert('fact_plays', { ...playToRow(expectedPlays[0]), game_id: 'gm0161', yard_gain: 0 });
    for (const event of expectedEvents.filter(e => e.gameId === 'gm0001'))
      await insert('fact_events', { ...eventToRow(event), game_id: 'gm0161' });
    for (const state of (
      await db.runAndReadAll("SELECT * FROM fact_game_states WHERE game_id='gm0001'")
    ).getRowObjectsJson())
      await insert('fact_game_states', { ...gameStateToRow(parseGameStateRow(state)), game_id: 'gm0161' });
    await assert.rejects(checkStoredDatabase(db), /Yard Gain/);
    await assert.rejects(db.run("UPDATE fact_plays SET drive_number=1 WHERE game_id='gm0001'"), /Constraint/);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
});

test('stored Rulebook outcomes permit turnover on downs and an unblocked missed Field Goal', async () => {
  for (const missedFieldGoal of [false, true]) {
    const fixture = buildImplicitTurnoverFixture({ missedFieldGoal });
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
      for (const e of fixture.events) await insert('fact_events', { ...eventToRow(e) });
      for (const s of fixture.states) await insert('fact_game_states', { ...gameStateToRow(s) });
      await checkStoredDatabase(db);
    } finally {
      db.closeSync();
      instance.closeSync();
    }
  }
});
