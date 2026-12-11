import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { parsePlayerGameStats, parseTeamGameStats } from '../src/football-entities.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';

const contract = JSON.parse(readFileSync('test/support/statistics-representation-contract.json', 'utf8'));

test('stored statistics preserve baseline fields, mappings, integer constraints, and stat columns', () => {
  const statColumns = readFileSync('sql/schema.sql', 'utf8')
    .match(/ {4}-- BEGIN (?:player|team)-game-metrics\n[\s\S]*? {4}-- END (?:player|team)-game-metrics\n/g)
    ?.join('');
  assert.equal(
    createHash('sha256')
      .update(statColumns ?? '')
      .digest('hex'),
    contract.statColumnsSha256,
  );
  function check<T extends object>({
    row,
    parseRow,
    toRow,
    parse,
  }: {
    row: Record<string, unknown>;
    parseRow: (value: unknown) => T;
    toRow: (value: T) => object;
    parse: (value: unknown) => T;
  }) {
    const stats = parseRow(row);
    assert.deepEqual(toRow(stats), row);
    assert.deepEqual(parseRow(JSON.parse(JSON.stringify(row))), stats);
    for (const [key, value] of Object.entries(stats)) {
      // Snaps and Games played are tied together; their own test covers them.
      if (typeof value !== 'number' || ['week', 'gamesPlayed', 'snaps'].includes(key)) continue;
      const minimum = contract.signedMetrics.includes(key) ? -2147483648 : 0;
      assert.deepEqual(parse({ ...stats, [key]: minimum }), { ...stats, [key]: minimum });
      assert.deepEqual(parse({ ...stats, [key]: 2147483647 }), { ...stats, [key]: 2147483647 });
      for (const invalid of [minimum - 1, 2147483648, 0.5, null, undefined]) {
        assert.throws(() => parse({ ...stats, [key]: invalid }), TypeError, key);
      }
    }
  }
  check({
    row: contract.player,
    parseRow: parsePlayerGameStatsRow,
    toRow: playerGameStatsToRow,
    parse: parsePlayerGameStats,
  });
  check({ row: contract.team, parseRow: parseTeamGameStatsRow, toRow: teamGameStatsToRow, parse: parseTeamGameStats });
});

dbTest('representation generation, imports, and typechecking work with calculation modules unavailable', () => {
  const directory = mkdtempSync(join(tmpdir(), 'clash-stat-representation-'));
  try {
    for (const folder of ['src', 'scripts', 'sql', 'docs']) {
      cpSync(folder, join(directory, folder), {
        recursive: true,
        filter: source =>
          !/\.duckdb(?:\.wal)?$/.test(source) &&
          !/game-stats\.ts$/.test(source) &&
          !/generate-stat-calculations\.ts$/.test(source),
      });
    }
    mkdirSync(join(directory, 'data'));
    cpSync('data/teams.json', join(directory, 'data/teams.json'));
    cpSync('biome.json', join(directory, 'biome.json'));
    cpSync('.gitignore', join(directory, '.gitignore'));
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'));
    writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
    mkdirSync(join(directory, 'test/support'), { recursive: true });
    for (const file of [
      'statistics-representation-contract.json',
      'statistics-isolation-proof.ts',
      'stored-game.ts',
      'game-fixtures.ts',
      'play-cases.ts',
    ])
      cpSync(`test/support/${file}`, join(directory, 'test/support', file));
    const run = (args: string[]) => {
      const result = spawnSync(process.execPath, args, { cwd: directory, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stdout + result.stderr);
    };
    run(['scripts/generate-stat-representation.ts', '--check']);
    run(['test/support/statistics-isolation-proof.ts']);
    run([
      'node_modules/typescript/bin/tsc',
      '--noEmit',
      '--strict',
      '--target',
      'ES2022',
      '--module',
      'NodeNext',
      '--allowImportingTsExtensions',
      '--skipLibCheck',
      'test/support/statistics-isolation-proof.ts',
    ]);
    // Restore only calculation tooling, leaving every TypeScript metric implementation absent.
    cpSync('scripts/generate-stat-calculations.ts', join(directory, 'scripts/generate-stat-calculations.ts'));
    for (const file of readdirSync('test').filter(file => file.endsWith('.test.ts')))
      cpSync(`test/${file}`, join(directory, 'test', file));
    run(['scripts/generate-stat-calculations.ts', '--check']);
    const representationFiles = ['sql/schema.sql', 'docs/design/LOGICAL-DATA-MODEL.md'];
    const representation = representationFiles.map(file => readFileSync(join(directory, file), 'utf8'));
    const queryPath = join(directory, 'sql/stats/calculate-player-game-stats.sql');
    const originalQuery = readFileSync(queryPath, 'utf8');
    const templatePath = join(directory, 'sql/stats/templates/game-stat-values.sql.template');
    const template = readFileSync(templatePath, 'utf8');
    assert.ok(template.includes('MAX(value)'));
    writeFileSync(templatePath, template.replace('MAX(value)', 'MIN(value)'));
    const stale = spawnSync(process.execPath, ['scripts/generate-stat-calculations.ts', '--check'], {
      cwd: directory,
      encoding: 'utf8',
    });
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr, /Regenerate statistics artifact/);
    run(['scripts/generate-stat-representation.ts', '--check']);
    run(['scripts/generate-stat-calculations.ts']);
    run(['scripts/generate-stat-calculations.ts', '--check']);
    assert.notEqual(readFileSync(queryPath, 'utf8'), originalQuery);
    assert.deepEqual(
      representationFiles.map(file => readFileSync(join(directory, file), 'utf8')),
      representation,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
