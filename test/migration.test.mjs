import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('DuckDB migration preserves existing data', () => {
  const script = fileURLToPath(new URL('./migration_test.py', import.meta.url));
  const result = spawnSync('python3', [script], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
