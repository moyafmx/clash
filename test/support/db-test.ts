import { type TestContext, test } from 'node:test';

/** Declare a test that opens DuckDB. The fast tier (npm test) skips and reports it; the full tier runs it.
 * The fast tier also refuses to open DuckDB, so a test that needs it but uses plain test() fails there. */
export function dbTest(name: string, run: (t: TestContext) => void | Promise<void>) {
  return test(name, { skip: process.env.CLASH_TEST_TIER === 'fast' && 'needs DuckDB: npm run test:full' }, run);
}
