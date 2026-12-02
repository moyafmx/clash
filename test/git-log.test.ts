import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

test('Git recording preserves literal arguments without executing Git or requiring metadata access', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'clash-git-record-'));
  try {
    const bin = join(cwd, 'bin');
    mkdirSync(bin);
    const marker = join(cwd, 'git-was-executed');
    writeFileSync(
      join(bin, 'git'),
      `#!${process.execPath}\nrequire('node:fs').writeFileSync(process.env.CLASH_GIT_SENTINEL,'executed');\n`,
      { mode: 0o755 },
    );
    const args = ['status', '--short', 'literal space; $(not-a-command) `data`\nsecond line'];
    const run = () =>
      spawnSync(process.execPath, [resolve('scripts/log-git.ts'), 'agent-improvements', ...args], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CLASH_GIT_SENTINEL: marker },
      });
    const result = run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(existsSync(marker), false);
    assert.equal(existsSync(join(cwd, '.git')), false);
    assert.equal(run().status, 0);
    const lines = readFileSync(join(cwd, '.scratch/agent-improvements/git-commands.log'), 'utf8').trimEnd().split('\n');
    assert.equal(lines.length, 2);
    for (const line of lines) {
      const entry = JSON.parse(line);
      assert.deepEqual(entry.argv, ['git', ...args]);
      assert.match(entry.at, /^\d{4}-\d{2}-\d{2}T.*Z$/);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('Git recording rejects unsafe feature paths and missing commands', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'clash-git-record-'));
  try {
    for (const args of [[], ['agent-improvements'], ['../outside', 'status'], ['bad/path', 'status'], ['', 'status']]) {
      const result = spawnSync(process.execPath, [resolve('scripts/log-git.ts'), ...args], { cwd, encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Usage: npm run git:record/);
    }
    assert.equal(existsSync(join(cwd, '.scratch')), false);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
