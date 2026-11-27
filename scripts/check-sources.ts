// Code, tests, and scripts are written in TypeScript so the type check covers them.
// Fails on any JavaScript or Python file under src/, test/, or scripts/.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src', 'test', 'scripts'];
const OTHER_LANGUAGE = /\.(js|mjs|cjs|py)$/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const offenders = ROOTS.flatMap(files).filter(file => OTHER_LANGUAGE.test(file));
if (offenders.length) {
  console.error(offenders.map(file => `${file}: write code, tests, and scripts in TypeScript (.ts)`).join('\n'));
  process.exit(1);
}
console.log('sources ok: src/, test/, and scripts/ are TypeScript');
