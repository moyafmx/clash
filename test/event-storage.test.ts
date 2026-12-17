import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DuckDBConnection } from '@duckdb/node-api';
import { TYPESCRIPT_CALCULATORS } from '../src/game-stats.ts';
import { checkEvents } from '../src/record-checks.ts';
import {
  insertUncheckedGame,
  insertUncheckedRow,
  insertUncheckedRows,
  withTestDatabase,
} from './support/stored-game.ts';

async function withDb(run: (connection: DuckDBConnection) => Promise<void>): Promise<void> {
  await withTestDatabase(async connection => {
    await insertUncheckedGame(
      connection,
      parseGame({
        gameId: 'gm0001',
        leagueId: 'TEST',
        seasonId: 'TEST',
        scheduledGameId: 'gm0001',
        week: 1,
        homeTeamId: 'CLE',
        awayTeamId: 'NE',
        periodSeconds: 900,
      }),
    );
    await insertUncheckedGame(
      connection,
      parseGame({
        gameId: 'gm0002',
        leagueId: 'TEST',
        seasonId: 'TEST',
        scheduledGameId: 'gm0002',
        week: 2,
        homeTeamId: 'CLE',
        awayTeamId: 'NE',
        periodSeconds: 900,
      }),
    );
    await run(connection);
  });
}

import { checkStoredDatabase, checkStoredEvents } from '../src/db-validation.ts';
import { parseEvent, parseGame, parsePlay } from '../src/football-entities.ts';
import { eventToRow, parseEventRow } from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';

const row = {
  possession_team_id: 'CLE',
  main_player_id: null,
  related_player_id: null,
  related_player_team_id: null,
  event_yards: null,
  is_play_start: true,
  is_play_end: true,
  game_id: 'gm0001',
  league_id: 'TEST',
  season_id: 'TEST',
  play_id: 1,
  event_id: 20,
  event_order: 1,
  event_name: 'sampleEvent',
  event_details: null,
  is_recorded: true,
};
async function addPlays(connection: DuckDBConnection): Promise<void> {
  await connection.run(
    "INSERT INTO fact_plays VALUES ('gm0001','TEST','TEST',1,1,1,'rush',5,'running','CLE',NULL,NULL,NULL,NULL),('gm0001','TEST','TEST',2,1,2,'rush',5,'running','CLE',NULL,NULL,NULL,NULL),('gm0002','TEST','TEST',1,1,1,'rush',5,'running','CLE',NULL,NULL,NULL,NULL)",
  );
}
dbTest('SQL stores ordered Events with independent identities scoped to their Play and Game', async () => {
  await withDb(async connection => {
    await addPlays(connection);
    const values = [
      { ...row, is_play_end: false },
      { ...row, event_id: 3, event_order: 2, is_play_start: false },
      { ...row, play_id: 2 },
      { ...row, game_id: 'gm0002' },
    ];
    await insertUncheckedRows(connection, 'fact_events', values);
    const actual = (
      await connection.runAndReadAll('SELECT * FROM fact_events ORDER BY game_id,play_id,event_order')
    ).getRowObjectsJson();
    assert.deepEqual(actual, values);
    for (const bad of [
      row,
      { ...row, event_id: 21 },
      { ...row, event_order: 3 },
      { ...row, play_id: 999 },
      { ...row, play_id: 3 },
      { ...row, game_id: 'gm0003' },
    ])
      await assert.rejects(insertUncheckedRow(connection, 'fact_events', bad), /Constraint Error/);
  });
});
dbTest('SQL enforces nonnull fields, positive numbers, full camelCase names, and name length', async () => {
  await withDb(async connection => {
    await addPlays(connection);
    for (const patch of [
      ...Object.keys(row)
        .filter(
          key =>
            !['main_player_id', 'related_player_id', 'related_player_team_id', 'event_yards', 'event_details'].includes(
              key,
            ),
        )
        .map(key => ({ [key]: null })),
      { event_id: 0 },
      { event_id: -1 },
      { event_order: 0 },
      { event_order: -1 },
      ...['', ' ', 'Event', 'event_name', 'event name', 'event-name', ' event', 'event\n', 'évent', 'a'.repeat(61)].map(
        event_name => ({ event_name }),
      ),
    ])
      await assert.rejects(insertUncheckedRow(connection, 'fact_events', { ...row, ...patch }), /Constraint Error/);
    await insertUncheckedRow(connection, 'fact_events', { ...row, event_name: 'a' });
    await insertUncheckedRow(connection, 'fact_events', {
      ...row,
      event_id: 2147483647,
      event_order: 2,
      event_name: 'a'.repeat(60),
    });
    assert.equal(
      (await connection.runAndReadAll('SELECT count(*) AS count FROM fact_events')).getRowObjectsJson()[0].count,
      '2',
    );
  });
});

dbTest('SQL batch audit detects empty Plays and order gaps without confusing Event IDs with order', async () => {
  await withDb(async connection => {
    await checkStoredEvents(connection);
    await checkStoredDatabase(connection, TYPESCRIPT_CALCULATORS);
    await addPlays(connection);
    await assert.rejects(checkStoredEvents(connection), /gm0001.*1.*missing_events/);
    await assert.rejects(checkStoredDatabase(connection, TYPESCRIPT_CALCULATORS), /missing_initial_game_state/);
    await insertUncheckedRow(connection, 'fact_events', row);
    await insertUncheckedRow(connection, 'fact_events', { ...row, play_id: 2 });
    await assert.rejects(checkStoredEvents(connection), /gm0002.*1.*missing_events/);
    await insertUncheckedRow(connection, 'fact_events', { ...row, game_id: 'gm0002', event_order: 2 });
    await assert.rejects(checkStoredEvents(connection), /nonconsecutive_event_order/);
    await connection.run("UPDATE fact_events SET event_order=1 WHERE game_id='gm0002'");
    await checkStoredEvents(connection);
    await insertUncheckedRow(connection, 'fact_events', { ...row, event_id: 3, event_order: 3 });
    await assert.rejects(checkStoredEvents(connection), /nonconsecutive_event_order/);
    await connection.run("UPDATE fact_events SET event_order=2 WHERE game_id='gm0001' AND play_id=1 AND event_id=3");
    await connection.run(
      "UPDATE fact_events SET is_play_start=(event_order=1), is_play_end=(event_order=2) WHERE game_id='gm0001' AND play_id=1",
    );
    await checkStoredEvents(connection);
    // Event completeness never disables the existing Play/Game State audit.
    await assert.rejects(checkStoredDatabase(connection, TYPESCRIPT_CALCULATORS), /missing_initial_game_state/);
  });
});

dbTest('Event fields survive TypeScript, real DuckDB, and flat JSON in Event order', async () => {
  const values = [
    { ...row, is_play_end: false },
    { ...row, event_id: 3, event_order: 2, is_play_start: false, event_name: 'anotherEvent' },
    { ...row, play_id: 2, event_name: 'a' },
    { ...row, game_id: 'gm0002', event_id: 2147483647, event_name: 'a'.repeat(60) },
  ];
  const events = values.map(parseEventRow);
  assert.deepEqual(events.map(eventToRow), values);
  await withDb(async connection => {
    await addPlays(connection);
    await insertUncheckedRows(
      connection,
      'fact_events',
      events.map(event => ({ ...eventToRow(event) })),
    );
    await checkStoredEvents(connection);
    const stored = (
      await connection.runAndReadAll('SELECT * FROM fact_events ORDER BY game_id,play_id,event_order')
    ).getRowObjectsJson();
    const text = JSON.stringify(stored);
    const parsed: unknown[] = JSON.parse(text);
    assert.deepEqual(parsed, values);
    assert.deepEqual(parsed.map(parseEventRow), events);
    const plays = [
      parsePlay({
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
        playDurationSeconds: 5,
        clockRunStopAfterPlay: 'running',
      }),
      parsePlay({
        leagueId: 'TEST',
        seasonId: 'TEST',
        possessionTeamId: 'CLE',
        mainPlayerId: null,
        relatedPlayerId: null,
        relatedPlayerTeamId: null,
        yardGain: null,
        gameId: 'gm0001',
        playId: 2,
        driveNumber: 1,
        playOrder: 2,
        playType: 'rush',
        playDurationSeconds: 5,
        clockRunStopAfterPlay: 'running',
      }),
      parsePlay({
        leagueId: 'TEST',
        seasonId: 'TEST',
        possessionTeamId: 'CLE',
        mainPlayerId: null,
        relatedPlayerId: null,
        relatedPlayerTeamId: null,
        yardGain: null,
        gameId: 'gm0002',
        playId: 1,
        driveNumber: 1,
        playOrder: 1,
        playType: 'rush',
        playDurationSeconds: 5,
        clockRunStopAfterPlay: 'running',
      }),
    ];
    assert.throws(
      () =>
        checkEvents({
          games: ['gm0001', 'gm0002'].map(gameId =>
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
          ),
          players: [],
          plays,
          events: parsed.map(parseEventRow),
        }),
      /requires|Expected/,
    );
  });
});
test('Event row mapping preserves all fields and reuses input validation', () => {
  assert.deepEqual(
    eventToRow(
      parseEvent({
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
        eventId: 20,
        eventOrder: 1,
        eventName: ' sampleEvent ',
        eventDetails: null,
        isRecorded: true,
      }),
    ),
    row,
  );
  for (const key of Object.keys(row).filter(
    key =>
      ![
        'main_player_id',
        'related_player_id',
        'related_player_team_id',
        'event_yards',
        'event_details',
        'is_recorded',
        'is_play_start',
        'is_play_end',
      ].includes(key),
  ))
    for (const value of [undefined, null, {}, true])
      assert.throws(() => parseEventRow({ ...row, [key]: value }), TypeError);
  for (const bad of [
    null,
    [],
    {},
    'event',
    { ...row, play_id: 999 },
    { ...row, event_id: '20' },
    { ...row, event_order: 1.5 },
    { ...row, event_name: 'BadName' },
    { ...row, event_name: 'bad_name' },
    { ...row, event_name: 'a'.repeat(61) },
  ])
    assert.throws(() => parseEventRow(bad), TypeError);
});
