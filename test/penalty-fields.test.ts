import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parseGame } from '../src/football-entities.ts';
import { eventToRow, parseEventRow } from '../src/rows.ts';
import { insertStoredGame } from './support/stored-game.ts';

const input = {
  leagueId: 'TEST',
  seasonId: 'TEST',
  gameId: 'gm0001',
  playId: 1,
  eventId: 1,
  eventOrder: 1,
  eventName: 'penaltyAccepted',
  eventDetails: 'scrimmage',
  eventYards: -10,
  possessionTeamId: 'CLE',
  mainPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
  isPlayStart: true,
  isPlayEnd: true,
  isRecorded: true,
};

test('penalty qualifiers and recording status survive the flat row boundary', () => {
  const event = parseEvent(input);
  assert.deepEqual(event, input);
  const row = eventToRow(event);
  assert.equal(row.event_details, 'scrimmage');
  assert.equal(row.is_recorded, true);
  assert.deepEqual(parseEventRow(JSON.parse(JSON.stringify(row))), event);
  assert.throws(() => parseEvent({ ...input, isRecorded: undefined }), TypeError);
  assert.throws(() => parseEvent({ ...input, eventDetails: undefined }), TypeError);
});

test('penalty Events reject invalid qualifiers, recording status, Players, and distances', () => {
  for (const patch of [
    { eventDetails: null },
    { eventDetails: 'holding' },
    { isRecorded: false },
    { eventYards: null },
    { mainPlayerId: 'pl1000' },
    { relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'NE' },
    { eventName: 'penaltyDeclined', eventDetails: null },
    { eventName: 'penaltiesOffset', eventDetails: null },
    { eventName: 'run', eventDetails: 'scrimmage' },
  ])
    assert.throws(() => parseEvent({ ...input, ...patch }), TypeError);
  for (const eventName of ['penaltyDeclined', 'penaltiesOffset']) {
    const outcome = { ...input, eventName, eventDetails: null, eventYards: null };
    assert.equal(parseEvent(outcome).eventDetails, null);
    assert.throws(() => parseEvent({ ...outcome, eventDetails: 'holding' }), TypeError);
    assert.throws(() => parseEvent({ ...outcome, isRecorded: false }), TypeError);
  }
});

test('flags distinguish named foulers from side-specific unnamed Team fouls', () => {
  const flag = { ...input, eventName: 'flag', eventDetails: 'holding', eventYards: null, mainPlayerId: 'pl1000' };
  assert.equal(parseEvent(flag).mainPlayerId, 'pl1000');
  assert.equal(
    parseEvent({ ...flag, mainPlayerId: null, relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'NE' }).relatedPlayerId,
    'pl1001',
  );
  for (const patch of [
    { mainPlayerId: null },
    { eventDetails: 'taunting' },
    { eventDetails: 'constructor' },
    { eventYards: 5 },
    { isRecorded: false },
    { relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'NE' },
    { mainPlayerId: null, relatedPlayerId: 'pl1001', relatedPlayerTeamId: 'CLE' },
    { eventDetails: 'defensiveDelayOfGame' },
  ])
    assert.throws(() => parseEvent({ ...flag, ...patch }), TypeError);
  for (const eventDetails of [
    'offensiveDelayOfGame',
    'defensiveDelayOfGame',
    'offensiveTooManyMenOnField',
    'defensiveTooManyMenOnField',
    'offensiveIllegalFormation',
  ])
    assert.equal(parseEvent({ ...flag, eventDetails, mainPlayerId: null }).eventDetails, eventDetails);
});

test('outcome Play types round-trip independently of action selection', async () => {
  const { parsePlay } = await import('../src/football-entities.ts');
  const { parsePlayRow, playToRow } = await import('../src/rows.ts');
  const base = {
    gameId: 'gm0001',
    leagueId: 'TEST',
    seasonId: 'TEST',
    playId: 1,
    driveNumber: 1,
    playOrder: 1,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: 'stopped',
    possessionTeamId: 'CLE',
    mainPlayerId: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: 0,
  };
  for (const playType of ['penalty', 'interception', 'fumble']) {
    const play = parsePlay({ ...base, playType });
    assert.deepEqual(parsePlayRow(playToRow(play)), play);
  }
  for (const playType of ['penalty', 'fumble'])
    assert.equal(parsePlay({ ...base, playType, driveNumber: null, playOrder: null }).driveNumber, null);
});

test('DuckDB stores explicit penalty metadata and rejects mismatched qualifiers', async () => {
  const { DuckDBInstance } = await import('@duckdb/node-api');
  const { readFileSync } = await import('node:fs');
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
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
    await connection.run(
      "INSERT INTO fact_plays VALUES ('gm0001','TEST','TEST',1,1,1,'penalty',0,'stopped','CLE',NULL,NULL,NULL,-10)",
    );
    const row = eventToRow(parseEvent(input));
    const insert = async (value: Record<string, string | number | boolean | null>) =>
      connection.run(
        `INSERT INTO fact_events (${Object.keys(value).join(',')}) VALUES (${Object.keys(value)
          .map(() => '?')
          .join(',')})`,
        Object.values(value),
      );
    for (const patch of [
      { event_details: null },
      { event_details: 'holding' },
      { is_recorded: false },
      { event_yards: null },
      { event_name: 'penaltyDeclined', event_details: null },
    ])
      await assert.rejects(insert({ ...row, ...patch }), /Constraint Error/);
    await insert({ ...row });
    const stored = (await connection.runAndReadAll('SELECT * FROM fact_events')).getRowObjectsJson()[0];
    assert.deepEqual(parseEventRow(stored), parseEvent(input));
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});

test('stored copied Initial Game States are allowed only for proven continuation Fumbles', async () => {
  const { DuckDBInstance } = await import('@duckdb/node-api');
  const { readFileSync } = await import('node:fs');
  const { checkStoredPlayStates } = await import('../src/db-validation.ts');
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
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
    await connection.run(
      "INSERT INTO fact_plays VALUES ('gm0001','TEST','TEST',1,1,1,'interception',8,'running','CLE',NULL,NULL,NULL,-5),('gm0001','TEST','TEST',2,NULL,NULL,'fumble',3,'stopped','NE',NULL,NULL,NULL,-7)",
    );
    await connection.run(
      "INSERT INTO fact_game_states VALUES ('gm0001','TEST','TEST',1,1,'CLE','NE','CLE',0,0,3,3,1,10,70,'Q1',600,'stopped'),('gm0001','TEST','TEST',2,2,'CLE','NE','CLE',0,0,3,3,1,10,70,'Q1',600,'stopped')",
    );
    await assert.rejects(checkStoredPlayStates(connection), /possession_mismatch/);
    await connection.run(
      "INSERT INTO fact_events (game_id,league_id,season_id,play_id,event_id,event_order,event_name,is_play_start,is_play_end,possession_team_id,event_yards,event_details,is_recorded) VALUES ('gm0001','TEST','TEST',1,9,1,'interceptionReturn',TRUE,TRUE,'NE',20,NULL,TRUE),('gm0001','TEST','TEST',2,1,1,'fumble',TRUE,TRUE,'NE',NULL,NULL,TRUE)",
    );
    await checkStoredPlayStates(connection);
    await connection.run('UPDATE fact_game_states SET yards_to_goal=69 WHERE play_id=2');
    await assert.rejects(checkStoredPlayStates(connection), /possession_mismatch/);
    await connection.run('UPDATE fact_game_states SET yards_to_goal=70 WHERE play_id=2');
    await connection.run("UPDATE fact_events SET event_name='run' WHERE play_id=1");
    await assert.rejects(checkStoredPlayStates(connection), /possession_mismatch/);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});

test('DuckDB distinguishes unnamed Team fouls from named Player fouls', async () => {
  const { DuckDBInstance } = await import('@duckdb/node-api');
  const { readFileSync } = await import('node:fs');
  const { parsePlayer, ratingKeys } = await import('../src/football-entities.ts');
  const { playerToRow } = await import('../src/rows.ts');
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  const insert = async (table: string, value: Record<string, string | number | boolean | null>) =>
    connection.run(
      `INSERT INTO ${table} (${Object.keys(value).join(',')}) VALUES (${Object.keys(value)
        .map(() => '?')
        .join(',')})`,
      Object.values(value),
    );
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
    for (const [playerId, teamId] of [
      ['pl1000', 'CLE'],
      ['pl1001', 'NE'],
    ]) {
      const player = parsePlayer({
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
      });
      await insert('dim_players', { ...playerToRow(player) });
    }
    await connection.run(
      "INSERT INTO fact_plays VALUES ('gm0001','TEST','TEST',1,1,1,'penalty',0,'stopped','CLE',NULL,NULL,NULL,-10)",
    );
    const flag = eventToRow(
      parseEvent({ ...input, eventName: 'flag', eventDetails: 'holding', eventYards: null, mainPlayerId: 'pl1000' }),
    );
    for (const patch of [
      { main_player_id: null },
      { event_details: 'unknownFoul' },
      { event_details: null },
      { is_recorded: false },
      { event_yards: 5 },
      { related_player_id: 'pl1001', related_player_team_id: 'NE' },
      { main_player_id: null, related_player_id: 'pl1000', related_player_team_id: 'CLE' },
      { event_details: 'defensiveTooManyMenOnField' },
    ])
      await assert.rejects(insert('fact_events', { ...flag, ...patch }), /Constraint Error/);
    await insert('fact_events', { ...flag });
    await insert('fact_events', {
      ...flag,
      event_id: 2,
      event_order: 2,
      event_details: 'defensiveTooManyMenOnField',
      main_player_id: null,
    });
    await insert('fact_events', {
      ...flag,
      event_id: 3,
      event_order: 3,
      main_player_id: null,
      related_player_id: 'pl1001',
      related_player_team_id: 'NE',
    });
    assert.equal(
      (await connection.runAndReadAll('SELECT count(*) AS n FROM fact_events')).getRowObjectsJson()[0].n,
      '3',
    );
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});
