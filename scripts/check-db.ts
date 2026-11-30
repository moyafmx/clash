import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';

const instance = await DuckDBInstance.create(process.argv[2] ?? 'database/nonstop.duckdb', {
  access_mode: 'READ_ONLY',
});
const connection = await instance.connect();
try {
  await checkStoredDatabase(connection);
  console.log('Database records valid: relationships, Play Types, Drives, and Clock continuity');
} finally {
  connection.closeSync();
  instance.closeSync();
}
