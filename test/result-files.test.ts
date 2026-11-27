import assert from 'node:assert/strict';
import { test } from 'node:test';
import { staleResultFiles } from '../scripts/result-files.ts';

const run = (stamp: string) => [`${stamp}.xml`, `${stamp}_coverage.txt`];

test('selects both files of every run older than the newest ones kept', () => {
  const names = [...run('2026-01-03_000000'), ...run('2026-01-01_000000'), ...run('2026-01-02_000000')];
  assert.deepEqual(staleResultFiles(names, 2).sort(), run('2026-01-01_000000'));
  assert.deepEqual(staleResultFiles(names, 3), []);
  assert.deepEqual(staleResultFiles(names, 0).sort(), [...names].sort());
});

test('never selects files that are not saved test results', () => {
  const names = [...run('2026-01-01_000000'), 'coverage.lcov', 'notes.txt', '2026-01-01_000000.txt'];
  assert.deepEqual(staleResultFiles(names, 0).sort(), run('2026-01-01_000000'));
});

test('counts a run with a missing file as one run', () => {
  const names = ['2026-01-01_000000_coverage.txt', ...run('2026-01-02_000000')];
  assert.deepEqual(staleResultFiles(names, 1), ['2026-01-01_000000_coverage.txt']);
});
