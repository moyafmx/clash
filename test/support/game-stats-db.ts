import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type DuckDBConnection, DuckDBInstance, type DuckDBValue } from '@duckdb/node-api';
import { checkStoredDatabase } from '../../src/db-validation.ts';
import { calculateGameStats } from '../../src/game-stats.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  playerToRow,
  playToRow,
  teamGameStatsToRow,
} from '../../src/rows.ts';
import type { buildClosingGameFixture } from './game-fixtures.ts';
export async function insertRow(db: DuckDBConnection, table: string, row: Record<string, DuckDBValue>) {
  await db.run(
    `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
      .map(() => '?')
      .join(',')})`,
    Object.values(row),
  );
}

export async function withStoredGame(
  fixture: ReturnType<typeof buildClosingGameFixture>,
  run: (db: DuckDBConnection) => Promise<void>,
) {
  const instance = await DuckDBInstance.create(':memory:');
  const db = await instance.connect();
  try {
    await db.run(readFileSync('database/schema.sql', 'utf8'));
    await db.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
    );
    await insertRow(db, 'dim_games', { ...gameToRow(fixture.game) });
    for (const p of fixture.players) await insertRow(db, 'dim_players', { ...playerToRow(p) });
    for (const p of fixture.plays) await insertRow(db, 'fact_plays', { ...playToRow(p) });
    for (const e of fixture.events) await insertRow(db, 'fact_events', { ...eventToRow(e) });
    for (const s of fixture.states) await insertRow(db, 'fact_game_states', { ...gameStateToRow(s) });
    await run(db);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
}

export async function checkStatsRoundTrip(fixture: Parameters<typeof withStoredGame>[0]) {
  await withStoredGame(fixture, async db => {
    const expected = calculateGameStats(fixture);
    const players = (
      await db.runAndReadAll(readFileSync('database/calculate-player-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    const teams = (
      await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    assert.deepEqual(players.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(teams.map(parseTeamGameStatsRow), expected.teams);
    for (const row of players)
      await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(parsePlayerGameStatsRow(row)) });
    for (const row of teams)
      await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(parseTeamGameStatsRow(row)) });
    const storedPlayers = (
      await db.runAndReadAll('SELECT * FROM fact_player_game_stats ORDER BY player_id')
    ).getRowObjectsJson();
    assert.deepEqual(storedPlayers.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(
      JSON.parse(JSON.stringify(expected.players.map(playerGameStatsToRow))).map(parsePlayerGameStatsRow),
      expected.players,
    );
    await checkStoredDatabase(db);
  });
}
