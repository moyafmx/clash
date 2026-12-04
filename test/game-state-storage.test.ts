import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DuckDBConnection } from '@duckdb/node-api';
import { DuckDBInstance } from '@duckdb/node-api';
import { parseGame } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { insertStoredGame } from './support/stored-game.ts';

async function withDb(run: (connection: DuckDBConnection) => Promise<void>): Promise<void> {
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    await connection.run(readFileSync('sql/schema.sql', 'utf8'));
    await connection.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England'),('KC','tm03','Chiefs','Kansas City')",
    );
    await insertStoredGame(
      connection,
      parseGame({
        gameId: 'gm0001',
        leagueId: 'TEST',
        seasonId: 'TEST',
        scheduledGameId: 'gm0001',
        week: 1,
        homeTeamId: 'CLE',
        awayTeamId: 'NE',
      }),
    );
    await insertStoredGame(
      connection,
      parseGame({
        gameId: 'gm0002',
        leagueId: 'TEST',
        seasonId: 'TEST',
        scheduledGameId: 'gm0002',
        week: 2,
        homeTeamId: 'CLE',
        awayTeamId: 'NE',
      }),
    );
    await run(connection);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

import { checkStoredDatabase, checkStoredPlayStates } from '../src/db-validation.ts';
import { parseGameState } from '../src/football-entities.ts';
import {
  eventToRow,
  gameStateToRow,
  parseEventRow,
  parseGameStateRow,
  parsePlayRow,
  playerToRow,
  playToRow,
} from '../src/rows.ts';

import { buildClosingGameFixture, checkClosingGameFixture } from './support/game-fixtures.ts';

const row = {
  game_id: 'gm0001',
  league_id: 'TEST',
  season_id: 'TEST',
  play_id: 1,
  game_state_sequence: 1,
  home_team_id: 'CLE',
  away_team_id: 'NE',
  possession_team_id: 'CLE',
  home_score: 0,
  away_score: 7,
  home_timeouts: 3,
  away_timeouts: 0,
  down: 1,
  yards_to_down: 10,
  yards_to_goal: 75,
  period: 'Q1',
  clock_seconds_remaining: 900,
  clock_run_stop_status: 'stopped',
};
const final = {
  ...row,
  play_id: 999,
  game_state_sequence: 999,
  down: null,
  yards_to_down: null,
  clock_seconds_remaining: 0,
  clock_run_stop_status: 'expired',
};
async function insert(connection: DuckDBConnection, value: Record<string, string | number | null>): Promise<void> {
  await connection.run(
    `INSERT INTO fact_game_states (${Object.keys(value).join(',')}) VALUES (${Object.keys(value)
      .map(() => '?')
      .join(',')})`,
    Object.values(value),
  );
}
test('SQL stores initial and final states without requiring a fictitious Play 999', async () => {
  await withDb(async connection => {
    await insert(connection, row);
    await insert(connection, final);
    assert.deepEqual(
      (await connection.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')).getRowObjectsJson(),
      [row, final],
    );
    await insert(connection, { ...row, game_id: 'gm0002' });
    for (const bad of [
      row,
      final,
      { ...row, play_id: 2, game_state_sequence: 2, game_id: 'gm0003' },
      { ...row, play_id: 2, game_state_sequence: 2, home_team_id: 'KC' },
      { ...row, play_id: 2, game_state_sequence: 2, home_team_id: 'NE', away_team_id: 'CLE' },
    ])
      await assert.rejects(insert(connection, bad), /Constraint Error/);
  });
});
test('SQL rejects invalid Game State values including partial null pairs', async () => {
  const bad = [
    { play_id: 0, game_state_sequence: 0 },
    { play_id: 1000, game_state_sequence: 1000 },
    { game_state_sequence: 2 },
    { possession_team_id: 'KC' },
    { home_score: -1 },
    { away_score: -1 },
    { home_timeouts: 4 },
    { away_timeouts: -1 },
    { down: 0 },
    { down: 5 },
    { down: null },
    { yards_to_down: null },
    { yards_to_down: 0 },
    { yards_to_down: 76 },
    { yards_to_goal: 101 },
    { yards_to_goal: -1 },
    { period: 'Q5' },
    { clock_seconds_remaining: 0 },
    { clock_seconds_remaining: -1 },
    { clock_run_stop_status: 'expired' },
    { clock_run_stop_status: 'paused' },
    ...Object.keys(row)
      .filter(key => key !== 'down' && key !== 'yards_to_down')
      .map(key => ({ [key]: null })),
  ];
  await withDb(async connection => {
    for (const patch of bad) await assert.rejects(insert(connection, { ...row, ...patch }), /Constraint Error/);
    for (const patch of [
      { down: 1 },
      { yards_to_down: 10 },
      { clock_seconds_remaining: 1 },
      { clock_run_stop_status: 'stopped' },
    ])
      await assert.rejects(insert(connection, { ...final, ...patch }), /Constraint Error/);
  });
});

const initialInput = {
  leagueId: 'TEST',
  seasonId: 'TEST',
  gameId: 'gm0001',
  playId: 1,
  gameStateSequence: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
  possessionTeamId: 'CLE',
  homeScore: 0,
  awayScore: 7,
  homeTimeouts: 3,
  awayTimeouts: 0,
  down: 1,
  yardsToDown: 10,
  yardsToGoal: 75,
  period: 'Q1',
  clockSecondsRemaining: 900,
  clockRunStopStatus: 'stopped',
};
test('maps all Game State fields and rejects malformed rows while preserving explicit nulls', () => {
  assert.deepEqual(gameStateToRow(parseGameState(initialInput)), row);
  assert.deepEqual(parseGameStateRow(row), parseGameState(initialInput));
  assert.deepEqual(gameStateToRow(parseGameStateRow(final)), final);
  for (const key of Object.keys(row)) {
    for (const value of [undefined, {}, true])
      assert.throws(() => parseGameStateRow({ ...row, [key]: value }), TypeError);
    if (key !== 'down' && key !== 'yards_to_down')
      assert.throws(() => parseGameStateRow({ ...row, [key]: null }), TypeError);
  }
  for (const bad of [
    null,
    [],
    'state',
    { ...row, play_id: 1000 },
    { ...row, down: null },
    { ...row, yards_to_down: null },
    { ...row, home_score: 0.5 },
  ])
    assert.throws(() => parseGameStateRow(bad), TypeError);
});
test('initial, kickoff, conversion, and final states survive DuckDB and JSON with real Play context', async () => {
  for (const fixture of [buildClosingGameFixture(), buildClosingGameFixture({ conversion: 'twoPointConversion' })]) {
    const { plays, states } = fixture;
    await withDb(async connection => {
      for (const player of fixture.players) {
        const data = playerToRow(player);
        await connection.run(
          `INSERT INTO dim_players (${Object.keys(data).join(',')}) VALUES (${Object.keys(data)
            .map(() => '?')
            .join(',')})`,
          Object.values(data),
        );
      }
      for (const play of plays) {
        const data = playToRow(play);
        await connection.run(
          `INSERT INTO fact_plays (${Object.keys(data).join(',')}) VALUES (${Object.keys(data)
            .map(() => '?')
            .join(',')})`,
          Object.values(data),
        );
      }
      for (const state of states) await insert(connection, { ...gameStateToRow(state) });
      await assert.rejects(checkStoredDatabase(connection, calculateGameStats), /missing_events/);
      for (const event of fixture.events) {
        const data = eventToRow(event);
        await connection.run(
          `INSERT INTO fact_events (${Object.keys(data).join(',')}) VALUES (${Object.keys(data)
            .map(() => '?')
            .join(',')})`,
          Object.values(data),
        );
      }
      const rows = (
        await connection.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')
      ).getRowObjectsJson();
      const text = JSON.stringify(rows);
      assert.match(text, /"down":null/);
      assert.match(text, /"yards_to_down":null/);
      const jsonRows: unknown[] = JSON.parse(text);
      const restored = jsonRows.map(parseGameStateRow);
      assert.deepEqual(restored, states);
      assert.ok(rows.every(value => Object.keys(value).length === 18));
      const restoredPlays = (await connection.runAndReadAll('SELECT * FROM fact_plays ORDER BY play_id'))
        .getRowObjectsJson()
        .map(parsePlayRow);
      assert.deepEqual(restoredPlays, plays);
      const restoredEvents = (
        await connection.runAndReadAll('SELECT * FROM fact_events ORDER BY game_id,play_id,event_order')
      )
        .getRowObjectsJson()
        .map(value => parseEventRow(JSON.parse(JSON.stringify(value))));
      assert.deepEqual(restoredEvents, fixture.events);
      checkClosingGameFixture({ ...fixture, plays: restoredPlays, states: restored, events: restoredEvents });
      await checkStoredDatabase(connection, calculateGameStats);
    });
  }
});

test('numeric boundary values survive SQL and JSON without changing type or nulls', async () => {
  const boundaries = [
    row,
    {
      ...row,
      play_id: 998,
      game_state_sequence: 998,
      down: 4,
      yards_to_down: 100,
      yards_to_goal: 100,
      home_score: 2147483647,
      home_timeouts: 0,
      away_timeouts: 3,
      period: 'OT',
      clock_seconds_remaining: 1,
      clock_run_stop_status: 'running',
    },
    { ...final, yards_to_goal: 0 },
  ];
  await withDb(async connection => {
    for (const value of boundaries) await insert(connection, value);
    const stored = (
      await connection.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')
    ).getRowObjectsJson();
    const restored: unknown[] = JSON.parse(JSON.stringify(stored));
    assert.deepEqual(restored.map(parseGameStateRow), boundaries.map(parseGameStateRow));
    assert.deepEqual(restored, boundaries);
  });
});

test('SQL validates both directions of the one-to-one relationship using the full composite key', async () => {
  await withDb(async connection => {
    await checkStoredPlayStates(connection);
    // Final states have no Play and must not be reported as orphans.
    await insert(connection, final);
    await checkStoredPlayStates(connection);
    await connection.run(
      "INSERT INTO fact_plays VALUES ('gm0001','TEST','TEST',1,1,1,'rush',6,'running','CLE',NULL,NULL,NULL,NULL)",
    );
    await assert.rejects(checkStoredPlayStates(connection), /gm0001.*1.*missing_initial_game_state/);
    await insert(connection, row);
    await checkStoredPlayStates(connection);
    await insert(connection, { ...row, play_id: 2, game_state_sequence: 2 });
    await assert.rejects(checkStoredPlayStates(connection), /gm0001.*2.*missing_play/);
    await connection.run("DELETE FROM fact_game_states WHERE game_id='gm0001' AND play_id=2");
    await connection.run(
      "INSERT INTO fact_plays VALUES ('gm0002','TEST','TEST',1,1,1,'rush',6,'running','CLE',NULL,NULL,NULL,NULL)",
    );
    await assert.rejects(checkStoredPlayStates(connection), /gm0002.*1.*missing_initial_game_state/);
    await insert(connection, { ...row, game_id: 'gm0002' });
    await checkStoredPlayStates(connection);
    // Primary keys enforce at most one row per side, including the final marker.
    await assert.rejects(insert(connection, row), /Constraint Error/);
    await assert.rejects(insert(connection, final), /Constraint Error/);
    await assert.rejects(
      connection.run(
        "INSERT INTO fact_plays VALUES ('gm0001','TEST','TEST',1,1,1,'rush',6,'running','CLE',NULL,NULL,NULL,NULL)",
      ),
      /Constraint Error/,
    );
    // Matching counts in different Games do not constitute a relationship.
    await connection.run("DELETE FROM fact_game_states WHERE game_id='gm0001' AND play_id=1");
    await connection.run("DELETE FROM fact_plays WHERE game_id='gm0002'");
    await assert.rejects(checkStoredPlayStates(connection), /missing_initial_game_state/);
  });
});

test('SQL accepts positive stopped OT completion and rejects Q4, OT2, running, and Down', async () => {
  await withDb(async connection => {
    const overtime = { ...final, period: 'OT', clock_seconds_remaining: 401, clock_run_stop_status: 'stopped' };
    for (const patch of [
      { period: 'Q4' },
      { period: 'OT2' },
      { clock_run_stop_status: 'running' },
      { clock_run_stop_status: 'expired' },
      { down: 1, yards_to_down: 10 },
      { clock_seconds_remaining: 0 },
    ])
      await assert.rejects(insert(connection, { ...overtime, ...patch }), /Constraint Error/);
    await insert(connection, overtime);
    const stored = (await connection.runAndReadAll('SELECT * FROM fact_game_states')).getRowObjectsJson();
    assert.deepEqual(stored, [overtime]);
    assert.deepEqual(parseGameStateRow(JSON.parse(JSON.stringify(stored[0]))), parseGameStateRow(overtime));
  });
});
