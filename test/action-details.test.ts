import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase, checkStoredEvents, checkStoredPlayStates } from '../src/db-validation.ts';
import {
  checkActionDetails,
  checkEvents,
  checkGameStates,
  checkPlays,
  parseEvent,
  parseGame,
  parsePlay,
  parsePlayer,
  ratingKeys,
} from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import {
  eventToRow,
  gameStateToRow,
  parseEventRow,
  parseGameStateRow,
  parsePlayRow,
  playerToRow,
  playToRow,
} from '../src/rows.ts';
import { buildKickoffTouchbackFixture } from './support/game-fixtures.ts';
import { makePlayCase } from './support/play-cases.ts';
import { insertStoredGame } from './support/stored-game.ts';

const game = parseGame({
  leagueId: 'TEST',
  scheduledGameId: 'gm0001',
  gameId: 'gm0001',
  seasonId: 'TEST',
  week: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
});
const players = [
  ['pl1000', 'CLE'],
  ['pl1001', 'CLE'],
  ['pl1002', 'NE'],
  ['pl1003', 'BUF'],
].map(([playerId, teamId]) =>
  parsePlayer({
    seasonId: 'TEST',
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
  mainPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
};
const playInput = {
  leagueId: game.leagueId,
  seasonId: game.seasonId,
  ...details,
  yardGain: null,
  gameId: game.gameId,
  playId: 1,
  driveNumber: 1,
  playOrder: 1,
  playType: 'pass',
  playDurationSeconds: 5,
  clockRunStopAfterPlay: 'stopped',
};
const eventInput = {
  leagueId: game.leagueId,
  seasonId: game.seasonId,
  ...details,
  eventYards: null,
  gameId: game.gameId,
  playId: 1,
  eventId: 1,
  eventOrder: 1,
  eventName: 'sampleEvent',
  eventDetails: null,
  isRecorded: true,
  isPlayStart: true,
  isPlayEnd: true,
};

test('Play Yard Gain and Event Yards accept optional signed distances and valid Player combinations', () => {
  for (const [parse, input, field] of [
    [parsePlay, playInput, 'yardGain'],
    [parseEvent, eventInput, 'eventYards'],
  ] as const) {
    for (const yardGain of [null, 0, -2, 12, -2147483648, 2147483647])
      assert.equal(Reflect.get(parse({ ...input, [field]: yardGain }), field), yardGain);
    for (const yardGain of [undefined, '2', true, 1.5, NaN, Infinity, -2147483649, 2147483648])
      assert.throws(() => parse({ ...input, [field]: yardGain }), TypeError);
    for (const patch of [
      {},
      { mainPlayerId: 'pl1000' },
      { relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'CLE' },
      { relatedPlayerId: 'pl1002', relatedPlayerTeamId: 'NE' },
      { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'CLE' },
      { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1002', relatedPlayerTeamId: 'NE' },
    ]) {
      const action = parse({ ...input, ...patch });
      checkActionDetails({ action, game, players });
    }
    for (const patch of [
      { possessionTeamId: undefined },
      { possessionTeamId: null },
      { possessionTeamId: 'cle' },
      { mainPlayerId: undefined },
      { mainPlayerId: 'bad' },
      { relatedPlayerId: undefined },
      { relatedPlayerTeamId: undefined },
      { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1002' },
      { mainPlayerId: 'pl1000', relatedPlayerTeamId: 'NE' },
      { mainPlayerId: 'pl1000', relatedPlayerId: 'bad', relatedPlayerTeamId: 'NE' },
      { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1002', relatedPlayerTeamId: 'bad' },
      { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1000', relatedPlayerTeamId: 'CLE' },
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
    { mainPlayerId: 'pl9999' },
    { mainPlayerId: 'pl1002' },
    { relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'NE' },
    { relatedPlayerId: 'pl9999', relatedPlayerTeamId: 'NE' },
    { relatedPlayerId: 'pl1003', relatedPlayerTeamId: 'BUF' },
    { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'NE' },
    { mainPlayerId: 'pl1000', relatedPlayerId: 'pl9999', relatedPlayerTeamId: 'NE' },
    { mainPlayerId: 'pl1000', relatedPlayerId: 'pl1003', relatedPlayerTeamId: 'BUF' },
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
  const fixture = makePlayCase('pass', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]);
  const first = fixture.events[0];
  const events = fixture.events;
  const validate = (values: typeof events) => checkEvents({ ...fixture, events: values });
  validate([...events].reverse());
  for (const patch of [{ isPlayStart: false }, { isPlayEnd: true }, { possessionTeamId: game.awayTeamId }])
    assert.throws(
      () => validate([parseEvent({ ...first, ...patch }), ...events.slice(1)]),
      /flags|possession|membership/,
    );
  assert.throws(() => validate(events.map(e => parseEvent({ ...e, isPlayEnd: false }))), /flags/);
  assert.throws(() => validate([parseEvent(eventInput)]));
});

test('real DuckDB and JSON preserve Players, signed distances, and Booleans and reject invalid relationships', async () => {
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
    await connection.run(readFileSync('sql/schema.sql', 'utf8'));
    await connection.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England'),('BUF','tm03','Bills','Buffalo')",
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
    for (const player of players) await insert('dim_players', { ...playerToRow(player) });
    const play = parsePlay({
      ...playInput,
      mainPlayerId: 'pl1000',
      relatedPlayerId: 'pl1001',
      relatedPlayerTeamId: 'CLE',
      yardGain: -2,
    });
    const event = parseEvent({
      ...eventInput,
      mainPlayerId: 'pl1000',
      relatedPlayerId: 'pl1002',
      relatedPlayerTeamId: 'NE',
      eventYards: -2,
    });
    for (const [table, valid] of [
      ['fact_plays', playToRow(play)],
      ['fact_events', eventToRow(event)],
    ] as const) {
      for (const patch of [
        { main_player_id: 'pl9999' },
        { main_player_id: 'pl1002' },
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
      'UPDATE fact_events SET main_player_id=NULL, related_player_id=NULL, related_player_team_id=NULL',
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
      "INSERT INTO fact_game_states VALUES ('gm0001','TEST','TEST',1,1,'CLE','NE','NE',0,0,3,3,1,10,75,'Q1',900,'stopped')",
    );
    await assert.rejects(checkStoredPlayStates(connection), /possession_mismatch/);
    await connection.run("UPDATE fact_game_states SET possession_team_id='CLE'");
    await checkStoredPlayStates(connection);
    await assert.rejects(checkStoredDatabase(connection, calculateGameStats), RangeError);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});

test('kickoff and touchback retain the kicker without a Main Player across TypeScript, DuckDB, and JSON', async () => {
  const fixture = buildKickoffTouchbackFixture();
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
    await connection.run(readFileSync('sql/schema.sql', 'utf8'));
    await connection.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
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
    await insert('dim_players', { ...playerToRow(fixture.players[0]) });
    const playRow = playToRow(fixture.plays[0]);
    const kickoffRow = eventToRow(fixture.events[0]);
    // Null Main Player does not relax Related Player existence, membership, or the paired Team requirement.
    for (const [table, row] of [
      ['fact_plays', playRow],
      ['fact_events', kickoffRow],
    ] as const) {
      for (const patch of [
        { related_player_id: 'pl9999' },
        { related_player_team_id: 'CLE' },
        { related_player_team_id: null },
        { related_player_id: null },
      ])
        await assert.rejects(insert(table, { ...row, ...patch }), /Constraint Error/);
      await insert(table, { ...row });
    }
    await insert('fact_events', { ...eventToRow(fixture.events[1]) });
    await insert('fact_game_states', { ...gameStateToRow(fixture.states[0]) });
    await checkStoredDatabase(connection, calculateGameStats);
    const restored = {
      ...fixture,
      plays: (await connection.runAndReadAll('SELECT * FROM fact_plays'))
        .getRowObjectsJson()
        .map(row => parsePlayRow(JSON.parse(JSON.stringify(row)))),
      states: (await connection.runAndReadAll('SELECT * FROM fact_game_states'))
        .getRowObjectsJson()
        .map(row => parseGameStateRow(JSON.parse(JSON.stringify(row)))),
      events: (await connection.runAndReadAll('SELECT * FROM fact_events ORDER BY event_order'))
        .getRowObjectsJson()
        .map(row => parseEventRow(JSON.parse(JSON.stringify(row)))),
    };
    assert.deepEqual(restored.plays, fixture.plays);
    assert.deepEqual(restored.states, fixture.states);
    assert.deepEqual(restored.events, fixture.events);
    assert.deepEqual(
      restored.events.map(event => [
        event.eventName,
        event.mainPlayerId,
        event.relatedPlayerId,
        event.isPlayStart,
        event.isPlayEnd,
      ]),
      [
        ['kickoff', null, fixture.players[0].playerId, true, false],
        ['touchback', null, fixture.players[0].playerId, false, true],
      ],
    );
    for (const row of [playRow, kickoffRow]) {
      assert.ok('main_player_id' in row);
      assert.ok(!('initial_player_id' in row));
    }
    checkGameStates(restored);
    checkPlays(restored);
    checkEvents({ ...restored, games: [restored.game] });
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});
