// Rebuild local-only/nonstop.duckdb from sql/schema.sql and the seed files in data/.
//
// Usage: npm run db:rebuild
//
// The database is built in a temporary file and only replaces the existing one if every
// row loads, so a failed rebuild leaves the old database untouched. Before the swap the old
// database is copied to local-only/nonstop.backup.duckdb, overwriting the previous backup.
// Close any open DuckDB session on the file first.
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { replaceDatabase } from './database-backup.ts';

const DATABASE = 'local-only/nonstop.duckdb';
const TEMP = 'local-only/nonstop.rebuild.duckdb';
const BACKUP = 'local-only/nonstop.backup.duckdb';
mkdirSync('local-only', { recursive: true });
const SCHEMA = 'sql/schema.sql';
// Load order respects foreign keys: Teams before anything that references them.
const SEEDS: [table: string, seed: string][] = [
  ['dim_teams', 'data/teams.json'],
  ['dim_players', 'data/players.json'],
  ['dim_games', 'data/games.json'],
];

rmSync(TEMP, { force: true });
rmSync(`${TEMP}.wal`, { force: true });
const instance = await DuckDBInstance.create(TEMP);
const connection = await instance.connect();
try {
  await connection.run(readFileSync(SCHEMA, 'utf8'));
  for (const [table, seed] of SEEDS) {
    const columns = (
      await connection.runAndReadAll(
        'SELECT column_name FROM information_schema.columns WHERE table_name = ? ORDER BY ordinal_position',
        [table],
      )
    )
      .getRows()
      .map(([name]) => String(name));
    await connection.run(`INSERT INTO ${table} SELECT ${columns.join(', ')} FROM read_json_auto(?)`, [seed]);
    const [[count]] = (await connection.runAndReadAll(`SELECT count(*) FROM ${table}`)).getRows();
    console.log(`${table}: ${count} rows from ${seed}`);
  }
  await checkStoredDatabase(connection, calculateGameStats);
} finally {
  connection.closeSync();
  instance.closeSync();
}
const backup = replaceDatabase({ next: TEMP, target: DATABASE, backup: BACKUP });
console.log(`rebuilt ${DATABASE}`);
console.log(backup ? `previous database saved to ${backup}` : 'no previous database to back up');
