// Mechanical checks for the domain document stack (see docs/agents/domain.md).
// 1. No term listed under `_Avoid_` in GLOSSARY.md appears in code or current docs.
// 2. Each design doc's `Doc Version` header matches the top row of its Revision History.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkLogicalModelExamples } from './model-examples.ts';

const HISTORY_HEADING = /^##\s+Appendix:\s*Revision History\s*$/im;
const FROZEN = new Set(['docs/design/00-clash-engine-project-description.md']);
const SCANNED = ['src', 'test', 'scripts', 'sql', 'docs/design', 'docs/adr', 'GLOSSARY.md'];
const SOURCE_OR_DOC = /\.(tsx?|sql|md)$/;

function files(path: string): string[] {
  if (statSync(path).isFile()) return SOURCE_OR_DOC.test(path) ? [path] : [];
  return readdirSync(path).flatMap(name => files(join(path, name)));
}

const glossary = readFileSync('GLOSSARY.md', 'utf8');
const avoided = glossary
  .split('\n')
  .filter(line => line.startsWith('_Avoid_:'))
  .flatMap(line => line.slice('_Avoid_:'.length).split(','))
  .map(term => term.trim())
  .filter(Boolean);
const escapeRegex = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const avoidedPattern = new RegExp(`\\b(${avoided.map(escapeRegex).join('|')})`);

const failures: string[] = [];

for (const file of SCANNED.flatMap(files)) {
  if (FROZEN.has(file)) continue;
  const text = readFileSync(file, 'utf8');
  // Revision history records what was true at the time, so old terms are allowed there.
  const current = text.split(HISTORY_HEADING)[0];
  current.split('\n').forEach((line, index) => {
    if (line.startsWith('_Avoid_:')) return;
    const match = line.match(avoidedPattern);
    if (match) failures.push(`${file}:${index + 1}: uses avoided glossary term "${match[1]}"`);
  });
}

function firstDataRow(lines: string[], headerIndex: number): string {
  const separator = (lines[headerIndex + 1] ?? '').split('|').slice(1, -1);
  if (!separator.length || !separator.every(cell => /^\s*:?-{3,}:?\s*$/.test(cell))) return '';
  const row = lines[headerIndex + 2] ?? '';
  if (!row.startsWith('|') || row.split('|').length !== lines[headerIndex].split('|').length) return '';
  return row.split('|').map(cell => cell.trim())[1] ?? '';
}

for (const file of files('docs/design')) {
  if (FROZEN.has(file) || !file.endsWith('.md')) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  const header = lines.findIndex(line => /^\|\s*Doc Version\s*\|/.test(line));
  const historyHeading = lines.findIndex(line => HISTORY_HEADING.test(line));
  if (header === -1) continue;
  if (historyHeading === -1) {
    failures.push(`${file}: versioned document requires a Revision History heading`);
    continue;
  }
  const historyTable = lines.findIndex((line, index) => index > historyHeading && /^\|\s*Version\s*\|/.test(line));
  const docVersion = firstDataRow(lines, header);
  const latest = historyTable === -1 ? '' : firstDataRow(lines, historyTable);
  if (!docVersion || !latest || docVersion !== latest)
    failures.push(
      `${file}: Doc Version ${docVersion || '(none)'} does not match latest Revision History row ${latest || '(none)'}`,
    );
}

// Finished features move to .scratch/done/, so the top level holds only work in progress.
const status = (file: string) => /^(?:\*\*)?Status:(?:\*\*)?\s*(\w[\w-]*)/m.exec(readFileSync(file, 'utf8'))?.[1];
for (const feature of existsSync('.scratch') ? readdirSync('.scratch') : []) {
  const folder = join('.scratch', feature);
  if (feature === 'done' || !statSync(folder).isDirectory()) continue;
  const issues = join(folder, 'issues');
  const records = [join(folder, 'spec.md'), ...(existsSync(issues) ? files(issues) : [])].filter(existsSync);
  if (records.length && records.every(file => ['resolved', 'wontfix'].includes(status(file) ?? '')))
    failures.push(`${folder}: every spec and ticket is resolved; move the folder to .scratch/done/`);
  else if (!files(folder).some(file => file.endsWith('.md')))
    failures.push(`${folder}: holds no spec, ticket, or notes; move the folder to .scratch/done/`);
}

// Tests hold fixture paths, not links.
const linking = [
  ...SCANNED.filter(path => path !== 'test'),
  'docs/agents',
  'docs/development-process.md',
  'README.md',
  'AGENTS.md',
];
for (const file of linking.filter(existsSync).flatMap(files)) {
  if (!SOURCE_OR_DOC.test(file)) continue;
  for (const [path] of readFileSync(file, 'utf8').matchAll(/\.scratch\/[\w./-]+\.md/g))
    if (!existsSync(path)) failures.push(`${file}: links missing ${path}`);
}

// AGENTS.md maps every src/ module; a folder is covered by its same-named entry point.
const agents = readFileSync('AGENTS.md', 'utf8');
const map = agents.split(/^## Where things live$/m)[1]?.split(/^## /m)[0] ?? '';
const mapped = new Set([...map.matchAll(/`(src\/[\w./-]+)`/g)].map(([, path]) => path));
for (const entry of readdirSync('src')) {
  const module = entry.endsWith('.ts') ? `src/${entry}` : `src/${entry}.ts`;
  if (!mapped.has(module) && !mapped.has(`src/${entry}/`))
    failures.push(`AGENTS.md: "Where things live" is missing ${module}`);
}
for (const path of mapped) if (!existsSync(path)) failures.push(`AGENTS.md: "Where things live" names missing ${path}`);

// README.md links every ADR, design doc, and agent doc, and every relative link in it resolves.
const readme = readFileSync('README.md', 'utf8');
const readmeLinks = new Set([...readme.matchAll(/\]\(([^)#\s]+)/g)].map(([, path]) => path));
for (const folder of ['docs/adr', 'docs/design', 'docs/agents'])
  for (const file of files(folder))
    if (file.endsWith('.md') && !readmeLinks.has(file)) failures.push(`README.md: does not link ${file}`);
for (const path of readmeLinks)
  if (!/^[a-z]+:/.test(path) && !path.startsWith('tmp/') && !existsSync(path))
    failures.push(`README.md: links missing ${path}`);

let exampleCount = 0;
try {
  exampleCount = checkLogicalModelExamples(readFileSync('docs/design/LOGICAL-DATA-MODEL.md', 'utf8'));
} catch (error) {
  failures.push(`docs/design/LOGICAL-DATA-MODEL.md: ${error instanceof Error ? error.message : String(error)}`);
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(
  `docs ok: ${avoided.length} avoided terms checked, design doc versions match their history, finished features archived, .scratch links resolve, src modules mapped, README links every doc, ${exampleCount} JSON examples validated`,
);
