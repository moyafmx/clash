// Runs the test suite with coverage and saves the results (npm test).
// Each run writes two files to tmp/test-results/, named by the run's date and time:
//   <time>.xml            JUnit XML test results
//   <time>_coverage.txt   the readable results, including the coverage report
// The exit code is the test runner's, so a failing test still fails npm test and the pre-commit hook.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readdirSync } from 'node:fs';

const DIR = 'tmp/test-results';
const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const testFiles = readdirSync('test').filter(name => name.endsWith('.test.ts')).map(name => `test/${name}`);

mkdirSync(DIR, { recursive: true });
const report = createWriteStream(`${DIR}/${stamp}_coverage.txt`);
const child = spawn(process.execPath, [
  '--test', '--experimental-test-coverage', '--test-coverage-include=src/**',
  '--test-reporter=spec', '--test-reporter-destination=stdout',
  '--test-reporter=junit', `--test-reporter-destination=${DIR}/${stamp}.xml`,
  ...testFiles,
], { stdio: ['inherit', 'pipe', 'inherit'] });

child.stdout.on('data', chunk => { process.stdout.write(chunk); report.write(chunk); });
child.on('close', code => {
  report.end(() => {
    console.log(`saved ${DIR}/${stamp}.xml and ${DIR}/${stamp}_coverage.txt`);
    process.exit(code ?? 1);
  });
});
