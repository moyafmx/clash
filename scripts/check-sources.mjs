// Code and tests are written in TypeScript so the type check covers them.
// Fails on any JavaScript file under src/ or test/.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src', 'test'];
const JAVASCRIPT = /\.(js|mjs|cjs)$/;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);
}

const offenders = ROOTS.flatMap(files).filter(file => JAVASCRIPT.test(file));
if (offenders.length) {
  console.error(offenders.map(file => `${file}: write code and tests in TypeScript (tests are test/*.test.ts)`).join('\n'));
  process.exit(1);
}
console.log('sources ok: src/ and test/ are TypeScript');
