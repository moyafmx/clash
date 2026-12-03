import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { replaceDatabase } from '../scripts/database-backup.ts';

function files() {
  const dir = mkdtempSync(join(tmpdir(), 'database-backup-'));
  const path = (name: string) => join(dir, name);
  return { dir, next: path('next.duckdb'), target: path('db.duckdb'), backup: path('backup.duckdb') };
}

test('a rebuild keeps the previous database and its write-ahead log as the single backup', t => {
  const { dir, next, target, backup } = files();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(backup, 'older backup');
  writeFileSync(target, 'loaded games');
  writeFileSync(`${target}.wal`, 'uncheckpointed changes');
  writeFileSync(next, 'rebuilt');
  assert.equal(replaceDatabase({ next, target, backup }), backup);
  assert.equal(readFileSync(target, 'utf8'), 'rebuilt');
  assert.equal(readFileSync(backup, 'utf8'), 'loaded games');
  assert.equal(readFileSync(`${backup}.wal`, 'utf8'), 'uncheckpointed changes');
  assert.equal(existsSync(`${target}.wal`), false);
  assert.equal(existsSync(next), false);
});

test('a backup never pairs with a stale write-ahead log from an older backup', t => {
  const { dir, next, target, backup } = files();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(`${backup}.wal`, 'stale');
  writeFileSync(target, 'loaded games');
  writeFileSync(next, 'rebuilt');
  replaceDatabase({ next, target, backup });
  assert.equal(readFileSync(backup, 'utf8'), 'loaded games');
  assert.equal(existsSync(`${backup}.wal`), false);
});

test('a first rebuild with no existing database reports that nothing was backed up', t => {
  const { dir, next, target, backup } = files();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(next, 'rebuilt');
  assert.equal(replaceDatabase({ next, target, backup }), null);
  assert.equal(readFileSync(target, 'utf8'), 'rebuilt');
  assert.equal(existsSync(backup), false);
});
