import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [feature, ...args] = process.argv.slice(2);
if (!feature || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(feature) || !args.length || !args[0].trim()) {
  console.error('Usage: npm run git:record -- <feature-slug> <git arguments...>');
  process.exit(1);
}
const directory = join('.scratch', feature);
mkdirSync(directory, { recursive: true });
const file = join(directory, 'git-commands.log');
appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), argv: ['git', ...args] })}\n`);
console.log(`Recorded ${file}`);
