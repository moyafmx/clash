import { readFileSync, writeFileSync } from 'node:fs';

export function generated(file: string, content: string) {
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== content) throw new Error(`Regenerate statistics artifact: ${file}`);
  } else writeFileSync(file, content);
}
