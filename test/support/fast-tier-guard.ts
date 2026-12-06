// Preloaded by the fast test tier (npm test). Opening DuckDB throws, so a test that needs DuckDB fails loudly
// unless it is declared with dbTest, which the fast tier skips. The full tier (npm run test:full) never loads this.
import { DuckDBInstance } from '@duckdb/node-api';

const refuse = () => {
  throw new Error(
    'DuckDB is not available in the fast test tier: declare this test with dbTest from test/support/db-test.ts',
  );
};
Object.assign(DuckDBInstance, { create: refuse, fromCache: refuse });
