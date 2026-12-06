// Runs the test suite and saves the results.
//   npm test            the fast tier: skips tests declared with dbTest and refuses to open DuckDB
//   npm run test:full   every test, with coverage
// Each run writes two files to tmp/test-results/, named by the run's date and time:
//   <time>.xml            JUnit XML test results
//   <time>_coverage.txt   the readable results, including the coverage report in a full run
// Only the most recent KEEP_RUNS runs are kept; older result files are deleted.
// The exit code is the test runner's, so a failing test still fails npm test and the pre-commit hook.
// With CLASH_QUIET_TESTS set (the pre-commit hook sets it), the terminal shows only the pass/fail counts and
// coverage total, plus the full output if anything fails. The saved files are the same either way.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { staleResultFiles } from './result-files.ts';

const DIR = 'tmp/test-results';
const KEEP_RUNS = 100;
const QUIET = Boolean(process.env.CLASH_QUIET_TESTS);
const FULL = process.argv.includes('--full');
const SUMMARY_LINE = /^ℹ (tests|pass|fail|skipped) |^ℹ all files /;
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
    ...(FULL
      ? [
          '--experimental-test-coverage',
          '--test-coverage-include=src/**',
          '--test-coverage-include=scripts/result-files.ts',
        ]
      : []),
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=junit',
    `--test-reporter-destination=${DIR}/${stamp}.xml`,
    ...testFiles,
  ],
  {
    stdio: ['inherit', 'pipe', 'inherit'],
    // The guard reaches every Node process the tests start, including scripts they run.
    env: FULL
      ? process.env
      : {
          ...process.env,
          CLASH_TEST_TIER: 'fast',
          NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${import.meta.dirname}/../test/support/fast-tier-guard.ts`,
        },
  },
);

let output = '';
child.stdout.on('data', chunk => {
  if (QUIET) output += chunk;
  else process.stdout.write(chunk);
  report.write(chunk);
});

child.on('close', code => {
  report.end(() => {
    if (QUIET) {
      const summary = output.split('\n').filter(line => SUMMARY_LINE.test(line));
      process.stdout.write(code === 0 ? `${summary.join('\n')}\n` : output);
    }
    for (const name of staleResultFiles(readdirSync(DIR), KEEP_RUNS)) rmSync(`${DIR}/${name}`);
    console.log(`saved ${DIR}/${stamp}.xml and ${DIR}/${stamp}_coverage.txt`);
    process.exit(code ?? 1);
  });
});
