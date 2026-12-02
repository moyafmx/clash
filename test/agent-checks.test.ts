import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

function withDocs(run: (cwd: string) => void) {
  const cwd = mkdtempSync(join(tmpdir(), 'clash-doc-check-'));
  try {
    for (const name of ['src', 'test', 'scripts', 'database', 'GLOSSARY.md'])
      symlinkSync(resolve(name), join(cwd, name));
    cpSync('docs', join(cwd, 'docs'), { recursive: true });
    run(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
function checkDocs(cwd: string) {
  return spawnSync(process.execPath, [resolve('scripts/check-docs.ts')], { cwd, encoding: 'utf8' });
}

test('documentation checking rejects version drift under the actual sentence-case history heading', () => {
  withDocs(cwd => {
    const file = join(cwd, 'docs/design/PLAY-TYPES.md');
    const lines = readFileSync(file, 'utf8').split('\n');
    const header = lines.findIndex(line => line.includes('Doc Version'));
    lines[header + 2] = lines[header + 2].replace(/\d+\.\d+/, '999.0');
    writeFileSync(file, lines.join('\n'));
    const result = checkDocs(cwd);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /PLAY-TYPES.*999\.0/);
  });
});

test('versioned documentation requires usable history and accepts heading capitalization', () => {
  withDocs(cwd => {
    const file = join(cwd, 'docs/design/PLAY-TYPES.md');
    const original = readFileSync(file, 'utf8');
    for (const heading of ['Revision history', 'Revision History', 'REVISION HISTORY']) {
      writeFileSync(file, original.replace('Revision history', heading));
      const result = checkDocs(cwd);
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
    for (const invalid of [
      original.replace(/^## Appendix: Revision history$/m, ''),
      original.replace(/^\| Version \| Date \| Summary of changes \|$/m, ''),
      original.replace(/(\| Version \| Date \| Summary of changes \|\n)[^\n]+/, '$1not a separator'),
    ]) {
      writeFileSync(file, invalid);
      const result = checkDocs(cwd);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /PLAY-TYPES.*(?:Revision History|latest Revision)/);
    }
    const glossary = readFileSync('GLOSSARY.md', 'utf8');
    const avoided = glossary
      .split('\n')
      .find(line => line.startsWith('_Avoid_:'))
      ?.split(':')[1]
      .split(',')[0]
      .trim();
    assert.ok(avoided);
    writeFileSync(file, `${original}\n${avoided}\n`);
    const historical = checkDocs(cwd);
    assert.equal(historical.status, 0, historical.stdout + historical.stderr);
  });
});

test('source checking rejects the original recovery helper positional boolean modes', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'clash-source-check-'));
  try {
    for (const name of ['src', 'test', 'scripts']) mkdirSync(join(cwd, name));
    writeFileSync(
      join(cwd, 'src/recovery.ts'),
      'function recoverFumble(carrier: string, allowReturn: boolean, allowTouchback: boolean, conversion = false) {}',
    );
    const result = spawnSync(process.execPath, [resolve('scripts/check-sources.ts')], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /recovery\.ts:1.*allowReturn.*named options/);
    assert.match(result.stderr, /conversion.*named options/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('source checking distinguishes owned boolean modes from named options and external callbacks', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'clash-source-options-'));
  try {
    for (const name of ['src', 'test', 'scripts']) mkdirSync(join(cwd, name));
    const file = join(cwd, 'src/options.ts');
    const run = () => spawnSync(process.execPath, [resolve('scripts/check-sources.ts')], { cwd, encoding: 'utf8' });
    writeFileSync(
      file,
      `
      function recover({ allowReturn }: { allowReturn: boolean }) {}
      const recoverWithOptions = (options: { allowReturn: boolean }) => {};
      external((value: boolean) => value);
      // function ignored(flag: boolean) {}
      const text = 'function ignored(flag: boolean) {}';
    `,
    );
    assert.equal(run().status, 0);
    for (const code of [
      'const recover = (flag?: boolean) => {};',
      'function recover(flag: boolean | undefined) {}',
      'class Recovery { recover(flag = true) {} }',
      'class Recovery { constructor(flag: false) {} }',
      'const recovery = { recover: function(flag: boolean) {} };',
    ]) {
      writeFileSync(file, code);
      const result = run();
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /flag.*named options/);
    }
    writeFileSync(file, '');
    writeFileSync(join(cwd, 'test/legacy.js'), '');
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, /legacy\.js.*TypeScript/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
