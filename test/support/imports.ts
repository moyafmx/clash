import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Every module specifier reachable from `entry` through relative imports, `entry`'s own included. */
export function reachableImports(entry: string): Set<string> {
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

/** The `@duckdb/` packages `entry` loads through its imports. */
export const duckdbImports = (entry: string) =>
  [...reachableImports(entry)].filter(specifier => specifier.startsWith('@duckdb/'));
