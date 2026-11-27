// Runs the test suite with coverage and saves the results (npm test).
// Each run writes two files to tmp/test-results/, named by the run's date and time:
//   <time>.xml            JUnit XML test results
//   <time>_coverage.txt   the readable results, including the coverage report
// Only the most recent KEEP_RUNS runs are kept; older result files are deleted.
// The exit code is the test runner's, so a failing test still fails npm test and the pre-commit hook.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readdirSync, rmSync } from 'node:fs';

const DIR = 'tmp/test-results';
const KEEP_RUNS = 100;
const RESULT_FILE = /^(\d{4}-\d{2}-\d{2}_\d{6})(\.xml|_coverage\.txt)$/;
const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const testFiles = readdirSync('test')
  .filter(name => name.endsWith('.test.ts'))
  .map(name => `test/${name}`);

mkdirSync(DIR, { recursive: true });
const report = createWriteStream(`${DIR}/${stamp}_coverage.txt`);
const child = spawn(
  process.execPath,
  [
    '--test',
    '--experimental-test-coverage',
    '--test-coverage-include=src/**',
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=junit',
    `--test-reporter-destination=${DIR}/${stamp}.xml`,
    ...testFiles,
  ],
  { stdio: ['inherit', 'pipe', 'inherit'] },
);

child.stdout.on('data', chunk => {
  process.stdout.write(chunk);
  report.write(chunk);
});
// Run stamps sort chronologically, so the newest runs are the last ones.
function pruneOldRuns(): void {
  const files = readdirSync(DIR).flatMap(name => {
    const run = RESULT_FILE.exec(name)?.[1];
    return run ? [{ name, run }] : [];
  });
  const runs = [...new Set(files.map(file => file.run))].sort();
  const stale = new Set(runs.slice(0, Math.max(0, runs.length - KEEP_RUNS)));
  for (const file of files) if (stale.has(file.run)) rmSync(`${DIR}/${file.name}`);
}

child.on('close', code => {
  report.end(() => {
    pruneOldRuns();
    console.log(`saved ${DIR}/${stamp}.xml and ${DIR}/${stamp}_coverage.txt`);
    process.exit(code ?? 1);
  });
});
