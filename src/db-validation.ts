import { readFileSync } from 'node:fs';
import type { DuckDBConnection } from '@duckdb/node-api';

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
}
