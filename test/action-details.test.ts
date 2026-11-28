import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase, checkStoredEvents, checkStoredPlayStates } from '../src/db-validation.ts';
import {
  checkActionDetails,
  checkEvents,
  parseEvent,
  parseGame,
  parsePlay,
  parsePlayer,
  ratingKeys,
} from '../src/model.ts';
import { eventToRow, parseEventRow, parsePlayRow, playerToRow, playToRow } from '../src/rows.ts';

const game = parseGame({ gameId: 'gm0001', seasonId: 'TEST', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' });
const players = [
  ['pl1000', 'CLE'],
  ['pl1001', 'CLE'],
  ['pl1002', 'NE'],
  ['pl1003', 'BUF'],
].map(([playerId, teamId]) =>
  parsePlayer({
    playerId,
    teamId,
    playerName: playerId,
    age: 25,
    injuryStatus: 'healthy',
    position: 'QB',
    detailedPosition: 'QB',
    playerUnit: 'offense',
    baseRatings: Object.fromEntries(ratingKeys.map(key => [key, 50])),
  }),
);
const details = {
  possessionTeamId: 'CLE',
  initialPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
  yardGain: null,
};
const playInput = {
  ...details,
  gameId: game.gameId,
  playId: 1,
  driveNumber: 1,
  playOrder: 1,
  playType: 'pass',
  playDurationSeconds: 5,
  clockRunStopAfterPlay: 'stopped',
};
const eventInput = {
  ...details,
  gameId: game.gameId,
  playId: 1,
  eventId: 1,
  eventOrder: 1,
  eventName: 'sampleEvent',
  isPlayStart: true,
  isPlayEnd: true,
};

test('Play and Event accept optional signed Yard Gain and exactly the valid Player combinations', () => {
  for (const [parse, input] of [
    [parsePlay, playInput],
    [parseEvent, eventInput],
  ] as const) {
    for (const yardGain of [null, 0, -2, 12, -2147483648, 2147483647])
      assert.equal(parse({ ...input, yardGain }).yardGain, yardGain);
    for (const yardGain of [undefined, '2', true, 1.5, NaN, Infinity, -2147483649, 2147483648])
      assert.throws(() => parse({ ...input, yardGain }), TypeError);
    for (const patch of [
      {},
      { initialPlayerId: 'pl1000' },
      { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'CLE' },
      { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1002', relatedPlayerTeamId: 'NE' },
    ]) {
      const action = parse({ ...input, ...patch });
      checkActionDetails({ action, game, players });
    }
    for (const patch of [
      { possessionTeamId: undefined },
      { possessionTeamId: null },
      { possessionTeamId: 'cle' },
      { initialPlayerId: undefined },
      { initialPlayerId: 'bad' },
      { relatedPlayerId: undefined },
      { relatedPlayerTeamId: undefined },
      { relatedPlayerId: 'pl1002', relatedPlayerTeamId: 'NE' },
      { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1002' },
      { initialPlayerId: 'pl1000', relatedPlayerTeamId: 'NE' },
      { initialPlayerId: 'pl1000', relatedPlayerId: 'bad', relatedPlayerTeamId: 'NE' },
      { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1002', relatedPlayerTeamId: 'bad' },
      { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1000', relatedPlayerTeamId: 'CLE' },
    ])
      assert.throws(() => parse({ ...input, ...patch }), TypeError);
  }
  for (const key of ['isPlayStart', 'isPlayEnd'])
    for (const value of [undefined, null, 0, 1, 'true', {}])
      assert.throws(() => parseEvent({ ...eventInput, [key]: value }), TypeError);
});

test('complete batches enforce Game participation, existing Players, and current roster membership', () => {
  for (const patch of [
    { possessionTeamId: 'BUF' },
    { initialPlayerId: 'pl9999' },
    { initialPlayerId: 'pl1002' },
    { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'NE' },
    { initialPlayerId: 'pl1000', relatedPlayerId: 'pl9999', relatedPlayerTeamId: 'NE' },
    { initialPlayerId: 'pl1000', relatedPlayerId: 'pl1003', relatedPlayerTeamId: 'BUF' },
  ]) {
    const play = parsePlay(playInput);
    const event = parseEvent(eventInput);
    assert.throws(
      () => checkEvents({ games: [game], players, plays: [play], events: [parseEvent({ ...eventInput, ...patch })] }),
      RangeError,
    );
    assert.throws(
      () => checkEvents({ games: [game], players, plays: [parsePlay({ ...playInput, ...patch })], events: [event] }),
      RangeError,
    );
  }
  assert.throws(
    () => checkEvents({ games: [], players, plays: [parsePlay(playInput)], events: [parseEvent(eventInput)] }),
    /Game reference/,
  );
});

test('interception and return preserve possession before each Event and validate the boundary markers', () => {
  const play = parsePlay({
    ...playInput,
    initialPlayerId: 'pl1000',
    relatedPlayerId: 'pl1001',
    relatedPlayerTeamId: 'CLE',
    yardGain: -8,
  });
  const first = parseEvent({ ...eventInput, isPlayEnd: false });
  const interception = parseEvent({
    ...eventInput,
    eventId: 7,
    eventOrder: 2,
    eventName: 'interception',
    isPlayStart: false,
    isPlayEnd: false,
    initialPlayerId: 'pl1000',
    relatedPlayerId: 'pl1002',
    relatedPlayerTeamId: 'NE',
    yardGain: 15,
  });
  const last = parseEvent({
    ...eventInput,
    eventId: 3,
    eventOrder: 3,
    eventName: 'return',
    isPlayStart: false,
    possessionTeamId: 'NE',
    initialPlayerId: 'pl1002',
    yardGain: 23,
  });
  const validate = (events: ReturnType<typeof parseEvent>[]) =>
    checkEvents({ games: [game], players, plays: [play], events });
  validate([last, first, interception]);
  for (const patch of [{ isPlayStart: false }, { isPlayEnd: true }, { possessionTeamId: 'NE' }])
    assert.throws(() => validate([parseEvent({ ...first, ...patch }), interception, last]), /flags|possession/);
  for (const patch of [{ isPlayStart: true }, { isPlayEnd: true }])
    assert.throws(() => validate([first, parseEvent({ ...interception, ...patch }), last]), /flags/);
  assert.throws(() => validate([first, interception, parseEvent({ ...last, isPlayEnd: false })]), /flags/);
  validate([parseEvent(eventInput)]);
});

test('real DuckDB and JSON preserve Players, negative Yard Gain, and Booleans and reject invalid relationships', async () => {
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  const insert = async (table: string, row: Record<string, string | number | boolean | null>) => {
    await connection.run(
      `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
        .map(() => '?')
        .join(',')})`,
      Object.values(row),
    );
  };
  try {
    await connection.run(readFileSync('database/schema.sql', 'utf8'));
    await connection.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England'),('BUF','tm03','Bills','Buffalo')",
    );
    await connection.run("INSERT INTO dim_games VALUES ('gm0001','TEST',1,'CLE','NE')");
    for (const player of players) await insert('dim_players', { ...playerToRow(player) });
    const play = parsePlay({
      ...playInput,
      initialPlayerId: 'pl1000',
      relatedPlayerId: 'pl1001',
      relatedPlayerTeamId: 'CLE',
      yardGain: -2,
    });
    const event = parseEvent({
      ...eventInput,
      initialPlayerId: 'pl1000',
      relatedPlayerId: 'pl1002',
      relatedPlayerTeamId: 'NE',
      yardGain: -2,
    });
    for (const [table, valid] of [
      ['fact_plays', playToRow(play)],
      ['fact_events', eventToRow(event)],
    ] as const) {
      for (const patch of [
        { initial_player_id: null },
        { initial_player_id: 'pl9999' },
        { initial_player_id: 'pl1002' },
        { related_player_id: null },
        { related_player_team_id: null },
        { related_player_id: 'pl9999' },
        { related_player_id: 'pl1000', related_player_team_id: 'CLE' },
        { related_player_team_id: valid.related_player_team_id === 'CLE' ? 'NE' : 'CLE' },
      ])
        await assert.rejects(insert(table, { ...valid, ...patch }), /Constraint Error/);
      await insert(table, { ...valid });
    }
    for (const [table, expected, parse] of [
      ['fact_plays', play, parsePlayRow],
      ['fact_events', event, parseEventRow],
    ] as const) {
      const [row] = (await connection.runAndReadAll(`SELECT * FROM ${table}`)).getRowObjectsJson();
      assert.deepEqual(parse(JSON.parse(JSON.stringify(row))), expected);
    }
    await checkStoredEvents(connection);
    for (const patch of ['is_play_start=false', 'is_play_end=false']) {
      await connection.run(`UPDATE fact_events SET ${patch}`);
      await assert.rejects(checkStoredEvents(connection), /invalid_event_boundaries/);
      await connection.run('UPDATE fact_events SET is_play_start=true, is_play_end=true');
    }
    // A no-Player Event may refer to either Game Team, but its first possession must match Play.
    await connection.run(
      'UPDATE fact_events SET initial_player_id=NULL, related_player_id=NULL, related_player_team_id=NULL',
    );
    await connection.run("UPDATE fact_events SET possession_team_id='NE'");
    await assert.rejects(checkStoredEvents(connection), /invalid_event_boundaries/);
    await connection.run("UPDATE fact_events SET possession_team_id='CLE'");
    // All Events in a group must reference a participating Team, including non-boundary Events.
    await connection.run('UPDATE fact_events SET is_play_end=false');
    await insert('fact_events', {
      ...eventToRow(parseEvent(eventInput)),
      event_id: 2,
      event_order: 2,
      is_play_start: false,
      possession_team_id: 'BUF',
    });
    await assert.rejects(checkStoredEvents(connection), /team_not_in_game/);
    await connection.run("UPDATE fact_events SET possession_team_id='NE' WHERE event_order=2");
    await checkStoredEvents(connection);
    await insert('fact_plays', {
      ...playToRow(parsePlay(playInput)),
      play_id: 2,
      play_order: 2,
      possession_team_id: 'BUF',
    });
    await insert('fact_events', { ...eventToRow(parseEvent(eventInput)), play_id: 2, possession_team_id: 'BUF' });
    await assert.rejects(checkStoredEvents(connection), /team_not_in_game/);
    await connection.run('DELETE FROM fact_events WHERE play_id=2');
    await connection.run('DELETE FROM fact_plays WHERE play_id=2');
    await connection.run(
      "INSERT INTO fact_game_states VALUES ('gm0001',1,1,'CLE','NE','NE',0,0,3,3,1,10,75,'Q1',900,'stopped')",
    );
    await assert.rejects(checkStoredPlayStates(connection), /possession_mismatch/);
    await connection.run("UPDATE fact_game_states SET possession_team_id='CLE'");
    await checkStoredDatabase(connection);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});
