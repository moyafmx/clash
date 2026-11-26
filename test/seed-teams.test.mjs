import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateTeamSeed } from '../src/team-seed.ts';

const rows = readFileSync('.scratch/initial-teams/spec.md', 'utf8').split('\n')
  .filter(line => /^\| \d+ \|/.test(line))
  .map(line => {
    const fields = line.split('|').map(value => value.trim());
    return { team_id: fields[4], short_name: fields[7], team_name: fields[6], region: fields[5] };
  });

function python(program, ...args) {
  const result = spawnSync('python3', ['-c', program, ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function createDatabase(path) {
  python("import duckdb,sys; from pathlib import Path; c=duckdb.connect(sys.argv[1]); c.execute(Path('database/schema.sql').read_text()); c.close()", path);
}

function readTeams(path) {
  const output = python("import duckdb,json,sys; c=duckdb.connect(sys.argv[1],read_only=True); cols=['team_id','short_name','team_name','region']; print(json.dumps([dict(zip(cols,row)) for row in c.execute('select '+','.join(cols)+' from sim_teams order by team_id').fetchall()])); c.close()", path);
  return JSON.parse(output);
}

function run(path) {
  return spawnSync(process.execPath, ['scripts/seed-teams.mjs', path], { encoding: 'utf8' });
}

test('loads the 32 specified Teams exactly and can be repeated', () => {
  const directory = mkdtempSync(join(tmpdir(), 'clash-seed-'));
  try {
    const path = join(directory, 'test.duckdb');
    createDatabase(path);
    assert.equal(rows.length, 32);
    for (let iteration = 0; iteration < 2; iteration++) {
      const result = run(path);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(readTeams(path), rows);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('conflicting IDs, short names or Team names roll back all new records', () => {
  for (const conflict of [
    ['tm20', 'ZZ', 'Existing', 'Existing'],
    ['tm32', 'WSH', 'Existing', 'Existing'],
    ['tm32', 'ZZ', 'cOmMaNdErS', 'Existing'],
  ]) {
    const directory = mkdtempSync(join(tmpdir(), 'clash-seed-'));
    try {
      const path = join(directory, 'test.duckdb');
      createDatabase(path);
      python("import duckdb,json,sys; c=duckdb.connect(sys.argv[1]); c.execute('insert into sim_teams values (?,?,?,?)',json.loads(sys.argv[2])); c.close()", path, JSON.stringify(conflict));
      const before = readTeams(path);
      const result = run(path);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /conflict/i);
      assert.deepEqual(readTeams(path), before);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
});

test('a missing database is not created', () => {
  const directory = mkdtempSync(join(tmpdir(), 'clash-seed-'));
  try {
    const path = join(directory, 'missing.duckdb');
    const result = run(path);
    assert.notEqual(result.status, 0);
    assert.throws(() => readFileSync(path));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('rejects a duplicate seed record even when there are 32 rows', () => {
  assert.equal(rows.length, 32);
  assert.throws(() => validateTeamSeed([...rows.slice(0, 31), rows[0]]), /duplicate/i);
});
