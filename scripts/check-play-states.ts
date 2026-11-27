import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredPlayStates } from '../src/db-validation.ts';

const instance = await DuckDBInstance.create(process.argv[2] ?? 'database/nonstop.duckdb', {
  access_mode: 'READ_ONLY',
});
const connection = await instance.connect();
try {
  await checkStoredPlayStates(connection);
  console.log('Play/Game State relationship valid: every Play has one initial state; final states are exempt');
} finally {
  connection.closeSync();
  instance.closeSync();
}
