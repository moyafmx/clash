import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

/** Every module specifier reachable from `entry` through relative imports, `entry`'s own included. */
function reachableImports(entry: string): Set<string> {
  const seen = new Set<string>();
  const specifiers = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const [, specifier] of source.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'([^']+)'/gms)) {
      specifiers.add(specifier);
      if (specifier.startsWith('.')) visit(join(dirname(file), specifier));
    }
  };
  visit(entry);
  return specifiers;
}

test('the Rank Metric definitions and calculation load without DuckDB', () => {
  const duckdb = [...reachableImports('src/rank-metrics.ts')].filter(specifier => specifier.startsWith('@duckdb/'));
  assert.deepEqual(duckdb, []);
});
