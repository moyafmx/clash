import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { DuckDBConnection } from '@duckdb/node-api';
import { DuckDBInstance } from '@duckdb/node-api';
import { insertStoredGame } from './support/stored-game.ts';

async function withDb(run: (connection: DuckDBConnection) => Promise<void>): Promise<void> {
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    await connection.run(readFileSync('sql/schema.sql', 'utf8'));
    await connection.run(
      "INSERT INTO dim_teams VALUES ('CLE', 'tm01', 'Browns', 'Cleveland'), ('NE', 'tm02', 'Patriots', 'New England')",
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

import { checkPlays, parseGame, parsePlay } from '../src/football-entities.ts';
import { parsePlayRow, playToRow } from '../src/rows.ts';

const row = {
  possession_team_id: 'CLE',
  main_player_id: null,
  related_player_id: null,
  related_player_team_id: null,
  yard_gain: null,
  game_id: 'gm0001',
  league_id: 'TEST',
  season_id: 'TEST',
  play_id: 1,
  drive_number: 1,
  play_order: 1,
  play_type: 'rush',
  play_duration_seconds: 0,
  clock_run_stop_after_play: 'stopped',
};
async function insert(
  connection: DuckDBConnection,
  value: Record<string, string | number | boolean | null>,
): Promise<void> {
  await connection.run(
    `INSERT INTO fact_plays (${Object.keys(value).join(', ')}) VALUES (${Object.keys(value)
      .map(() => '?')
      .join(', ')})`,
    Object.values(value),
  );
}
test('SQL stores Plays and enforces composite identity, order, references, and ranges', async () => {
  await withDb(async connection => {
    await insert(connection, row);
    assert.deepEqual((await connection.runAndReadAll('SELECT * FROM fact_plays')).getRowObjectsJson(), [row]);
    await insert(connection, { ...row, game_id: 'gm0002' });
    await insert(connection, { ...row, play_id: 2, drive_number: 2 });
    for (const bad of [row, { ...row, play_id: 3 }, { ...row, game_id: 'gm0003' }])
      await assert.rejects(insert(connection, bad), /Constraint Error/);
  });
  for (const bad of [
    { play_id: 0 },
    { play_id: 999 },
    { drive_number: 0 },
    { play_order: 0 },
    { play_duration_seconds: -1 },
    { play_type: 'run' },
    { clock_run_stop_after_play: 'paused' },
    ...Object.keys(row)
      .filter(key => !['main_player_id', 'related_player_id', 'related_player_team_id', 'yard_gain'].includes(key))
      .map(key => ({ [key]: null })),
  ])
    await withDb(connection => assert.rejects(insert(connection, { ...row, ...bad }), /Constraint Error/));
});

test('all valid Play Type and Clock combinations survive TypeScript, DuckDB, and JSON', async () => {
  const game = parseGame({
    leagueId: 'TEST',
    scheduledGameId: 'gm0001',
    gameId: 'gm0001',
    seasonId: 'TEST',
    week: 1,
    homeTeamId: 'CLE',
    awayTeamId: 'NE',
  });
  for (const playType of [
    'kickoff',
    'pass',
    'rush',
    'punt',
    'fieldGoal',
    'extraPoint',
    'twoPointConversion',
    'onsideKick',
  ])
    for (const clockRunStopAfterPlay of ['running', 'stopped', 'expired']) {
      const conversion = playType === 'extraPoint' || playType === 'twoPointConversion';
      if (conversion && clockRunStopAfterPlay === 'running') continue;
      const play = parsePlay({
        leagueId: game.leagueId,
        seasonId: game.seasonId,
        possessionTeamId: 'CLE',
        mainPlayerId: null,
        relatedPlayerId: null,
        relatedPlayerTeamId: null,
        yardGain: null,
        gameId: game.gameId,
        playId: conversion ? 2 : 1,
        driveNumber: ['kickoff', 'onsideKick'].includes(playType) ? null : 1,
        playOrder: ['kickoff', 'onsideKick'].includes(playType) ? null : conversion ? 2 : 1,
        playType,
        playDurationSeconds: !conversion && clockRunStopAfterPlay === 'expired' ? 30 : 0,
        clockRunStopAfterPlay,
      });
      const sequence = conversion
        ? [
            parsePlay({
              ...play,
              playId: 1,
              playOrder: 1,
              playType: 'rush',
              playDurationSeconds: clockRunStopAfterPlay === 'expired' ? 30 : 0,
              clockRunStopAfterPlay: clockRunStopAfterPlay === 'expired' ? 'expired' : 'stopped',
            }),
            play,
          ]
        : [play];
      const contexts = sequence.map(item => ({
        initialState: {
          gameId: game.gameId,
          playId: item.playId,
          gameStateSequence: item.playId,
          possessionTeamId: game.homeTeamId,
          clockSecondsRemaining: conversion && item.playId === 2 && clockRunStopAfterPlay === 'expired' ? 0 : 30,
          period: 'Q1' as const,
          clockRunStopStatus:
            conversion && item.playId === 2 && clockRunStopAfterPlay === 'expired'
              ? ('expired' as const)
              : ('stopped' as const),
        },
        possessionTeamIdAfterPlay: game.homeTeamId,
        touchdownTeamId: conversion && item.playId === 1 ? game.homeTeamId : null,
      }));
      checkPlays({ plays: sequence, contexts });
      await withDb(async connection => {
        for (const item of sequence) await insert(connection, { ...playToRow(item) });
        const stored = (
          await connection.runAndReadAll('SELECT * FROM fact_plays ORDER BY play_id')
        ).getRowObjectsJson();
        const restored = stored.map(value => parsePlayRow(JSON.parse(JSON.stringify(value))));
        assert.deepEqual(restored, sequence);
        assert.equal(Object.keys(stored[0]).length, 14);
        checkPlays({ plays: restored, contexts });
      });
    }
});
test('row mapping rejects malformed Play rows and preserves the exact field names', () => {
  const play = parsePlay({
    leagueId: 'TEST',
    seasonId: 'TEST',
    possessionTeamId: 'CLE',
    mainPlayerId: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: null,
    gameId: 'gm0001',
    playId: 1,
    driveNumber: 1,
    playOrder: 1,
    playType: 'rush',
    playDurationSeconds: 0,
    clockRunStopAfterPlay: 'stopped',
  });
  assert.deepEqual(playToRow(play), row);
  for (const key of Object.keys(row).filter(
    key =>
      ![
        'main_player_id',
        'related_player_id',
        'related_player_team_id',
        'yard_gain',
        'is_play_start',
        'is_play_end',
      ].includes(key),
  ))
    for (const value of [undefined, null, {}, true])
      assert.throws(() => parsePlayRow({ ...row, [key]: value }), TypeError);
  for (const bad of [
    null,
    [],
    'row',
    { ...row, play_id: 999 },
    { ...row, play_id: '1' },
    { ...row, play_duration_seconds: 0.5 },
    { ...row, play_type: 'field_goal' },
  ])
    assert.throws(() => parsePlayRow(bad), TypeError);
});
