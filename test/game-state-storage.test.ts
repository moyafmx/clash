import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DuckDBConnection } from '@duckdb/node-api';
import { DuckDBInstance } from '@duckdb/node-api';

async function withDb(run: (connection: DuckDBConnection) => Promise<void>): Promise<void> {
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    await connection.run(readFileSync('database/schema.sql', 'utf8'));
    await connection.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England'),('KC','tm03','Chiefs','Kansas City')",
    );
    await connection.run("INSERT INTO dim_games VALUES ('gm0001','TEST',1,'CLE','NE'),('gm0002','TEST',2,'CLE','NE')");
    await run(connection);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

import { checkGameStates, checkPlays, parseGame, parseGameState, parsePlay } from '../src/model.ts';
import { gameStateToRow, parseGameStateRow, playToRow } from '../src/rows.ts';

const row = {
  game_id: 'gm0001',
  play_id: 1,
  game_state_sequence: 1,
  home_team_id: 'CLE',
  away_team_id: 'NE',
  has_possession_team_id: 'CLE',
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
    { has_possession_team_id: 'KC' },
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
  gameId: 'gm0001',
  playId: 1,
  gameStateSequence: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
  hasPossessionTeamId: 'CLE',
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
test('maps all sixteen fields and rejects malformed rows while preserving explicit nulls', () => {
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
  const game = parseGame({ gameId: 'gm0001', seasonId: 'TEST', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' });
  for (const conversion of ['extraPoint', 'twoPointConversion']) {
    const closing = { ...initialInput, period: 'Q4', clockSecondsRemaining: 30 };
    const homeScore = conversion === 'extraPoint' ? 7 : 8;
    const plays = [
      parsePlay({
        gameId: game.gameId,
        playId: 1,
        driveNumber: 1,
        playOrder: 1,
        playType: 'kickoff',
        playDurationSeconds: 5,
        clockRunStopAfterPlay: 'stopped',
      }),
      parsePlay({
        gameId: game.gameId,
        playId: 2,
        driveNumber: 1,
        playOrder: 2,
        playType: 'run',
        playDurationSeconds: 10,
        clockRunStopAfterPlay: 'stopped',
      }),
      parsePlay({
        gameId: game.gameId,
        playId: 3,
        driveNumber: 1,
        playOrder: 3,
        playType: conversion,
        playDurationSeconds: 0,
        clockRunStopAfterPlay: 'stopped',
      }),
      parsePlay({
        gameId: game.gameId,
        playId: 4,
        driveNumber: 2,
        playOrder: 1,
        playType: 'kickoff',
        playDurationSeconds: 5,
        clockRunStopAfterPlay: 'running',
      }),
      parsePlay({
        gameId: game.gameId,
        playId: 5,
        driveNumber: 2,
        playOrder: 2,
        playType: 'run',
        playDurationSeconds: 10,
        clockRunStopAfterPlay: 'expired',
      }),
    ];
    const states = [
      parseGameState({ ...closing, down: null, yardsToDown: null }),
      parseGameState({ ...closing, playId: 2, gameStateSequence: 2, clockSecondsRemaining: 25 }),
      parseGameState({
        ...closing,
        playId: 3,
        gameStateSequence: 3,
        down: null,
        yardsToDown: null,
        yardsToGoal: 2,
        homeScore: 6,
        clockSecondsRemaining: 15,
      }),
      parseGameState({
        ...closing,
        playId: 4,
        gameStateSequence: 4,
        down: null,
        yardsToDown: null,
        hasPossessionTeamId: game.awayTeamId,
        homeScore,
        clockSecondsRemaining: 15,
      }),
      parseGameState({
        ...closing,
        playId: 5,
        gameStateSequence: 5,
        hasPossessionTeamId: game.awayTeamId,
        homeScore,
        clockSecondsRemaining: 10,
        clockRunStopStatus: 'running',
      }),
      parseGameState({
        ...closing,
        playId: 999,
        gameStateSequence: 999,
        down: null,
        yardsToDown: null,
        hasPossessionTeamId: game.awayTeamId,
        homeScore,
        clockSecondsRemaining: 0,
        clockRunStopStatus: 'expired',
      }),
    ];
    const context = {
      game,
      plays,
      periodSeconds: { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 },
      isComplete: true,
      kickoffReceivingTeamIds: new Map([
        [1, game.homeTeamId],
        [4, game.awayTeamId],
      ]),
      finalSituation: { hasPossessionTeamId: game.awayTeamId, yardsToGoal: 75 },
    };
    checkGameStates({ ...context, states });
    checkPlays({
      plays,
      contexts: plays.map((play, index) => ({
        initialState: states[index],
        hasPossessionTeamIdAfterPlay: states[index].hasPossessionTeamId,
        scoredTouchdown: play.playId === 2,
      })),
    });
    await withDb(async connection => {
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
      const rows = (
        await connection.runAndReadAll('SELECT * FROM fact_game_states ORDER BY play_id')
      ).getRowObjectsJson();
      const text = JSON.stringify(rows);
      assert.match(text, /"down":null/);
      assert.match(text, /"yards_to_down":null/);
      const jsonRows: unknown[] = JSON.parse(text);
      const restored = jsonRows.map(parseGameStateRow);
      assert.deepEqual(restored, states);
      assert.ok(rows.every(value => Object.keys(value).length === 16));
      checkGameStates({ ...context, states: restored });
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
