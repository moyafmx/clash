import { readFileSync } from 'node:fs';
import type { DuckDBConnection } from '@duckdb/node-api';
import { checkGameRecords } from './game-records.ts';
import { parseEventRow, parseGameRow, parseGameStateRow, parsePlayerRow, parsePlayRow } from './rows.ts';

async function checkRelationship(connection: DuckDBConnection, query: string, description: string): Promise<void> {
  const sql = readFileSync(new URL(`../database/${query}`, import.meta.url), 'utf8');
  const violations = (await connection.runAndReadAll(sql)).getRows();
  if (violations.length)
    throw new RangeError(`${description} relationship violations: ${violations.map(row => row.join(':')).join(', ')}`);
}
/** Checks completed batches; SQL primary keys already enforce uniqueness on both sides. */
export async function checkStoredPlayStates(connection: DuckDBConnection): Promise<void> {
  await checkRelationship(connection, 'validate-play-states.sql', 'Play/Game State');
}
export async function checkStoredEvents(connection: DuckDBConnection): Promise<void> {
  await checkRelationship(connection, 'validate-events.sql', 'Play/Event');
  await checkRelationship(connection, 'validate-action-teams.sql', 'Action/Game Teams');
}
export async function checkStoredDatabase(connection: DuckDBConnection): Promise<void> {
  await checkStoredPlayStates(connection);
  await checkStoredEvents(connection);
  await checkRelationship(connection, 'validate-game-clocks.sql', 'Game Clock');
  async function rows<T>(table: string, parse: (value: unknown) => T): Promise<T[]> {
    return (await connection.runAndReadAll(`SELECT * FROM ${table}`)).getRowObjectsJson().map(parse);
  }
  const games = await rows('dim_games', parseGameRow);
  const players = await rows('dim_players', parsePlayerRow);
  const plays = await rows('fact_plays', parsePlayRow);
  const events = await rows('fact_events', parseEventRow);
  const states = await rows('fact_game_states', parseGameStateRow);
  for (const game of games) {
    const gamePlays = plays.filter(play => play.gameId === game.gameId);
    const gameStates = states.filter(state => state.gameId === game.gameId);
    checkGameRecords({
      game,
      plays: gamePlays,
      states: gameStates,
      events: events.filter(event => event.gameId === game.gameId),
      players,
      periodSeconds: null,
      isComplete: gameStates.some(state => state.playId === 999),
      kickoffReceivingTeamIds: new Map(
        gamePlays.filter(play => play.playType === 'kickoff').map(play => [play.playId, play.possessionTeamId]),
      ),
    });
  }
}
