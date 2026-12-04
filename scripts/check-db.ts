import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';

const instance = await DuckDBInstance.create(process.argv[2] ?? 'local-only/nonstop.duckdb', {
  access_mode: 'READ_ONLY',
});
const connection = await instance.connect();
try {
  await checkStoredDatabase(connection, calculateGameStats);
  console.log(
    'Database records valid: relationships, Play Types, Drives, Clock continuity, and statistics formula agreement',
  );
} finally {
  connection.closeSync();
  instance.closeSync();
}
