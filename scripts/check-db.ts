import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { TYPESCRIPT_CALCULATORS } from '../src/game-stats.ts';
import { DATABASE } from './database-backup.ts';

const instance = await DuckDBInstance.create(process.argv[2] ?? DATABASE, {
  access_mode: 'READ_ONLY',
});
const connection = await instance.connect();
try {
  await checkStoredDatabase(connection, TYPESCRIPT_CALCULATORS);
  console.log(
    'Database records valid: relationships, Play Types, Drives, Clock continuity, statistics formula agreement, and Rank Metrics',
  );
} finally {
  connection.closeSync();
  instance.closeSync();
}
