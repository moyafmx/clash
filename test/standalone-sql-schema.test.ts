import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildClosingGameFixture } from './support/game-fixtures.ts';
import { withStoredGame } from './support/game-stats-db.ts';
import { checkSchemaContract, readSchemaContract } from './support/schema-contract.ts';

const applicationTables = readSchemaContract().tables;

test('application schema contains only source and statistics tables and SQL calculations leave it unchanged', async () => {
  await withStoredGame(buildClosingGameFixture(), async db => {
    await checkSchemaContract(db);
    const before = new Map<string, unknown>();
    for (const table of applicationTables)
      before.set(table, (await db.runAndReadAll(`SELECT * FROM ${table} ORDER BY ALL`)).getRowObjectsJson());
    const queries = [
      'database/calculate-player-game-stats.sql',
      'database/calculate-team-game-stats.sql',
      ...readdirSync('database/examples')
        .filter(file => file.endsWith('.sql'))
        .sort()
        .map(file => `database/examples/${file}`),
    ];
    assert.equal(queries.length, 10);
    for (const file of queries) {
      const query = readFileSync(file, 'utf8');
      const rows = (await db.runAndReadAll(query)).getRowObjectsJson();
      assert.deepEqual((await db.runAndReadAll(query)).getRowObjectsJson(), rows, file);
      await checkSchemaContract(db);
    }
    for (const table of applicationTables)
      assert.deepEqual(
        (await db.runAndReadAll(`SELECT * FROM ${table} ORDER BY ALL`)).getRowObjectsJson(),
        before.get(table),
        table,
      );
    await checkSchemaContract(db);
  });
});

for (const { name, sql, error } of [
  { name: 'view', sql: 'CREATE VIEW unexpected_stats AS SELECT 1 AS value', error: /Database objects differ/ },
  { name: 'table', sql: 'CREATE TABLE unexpected_stats (value INTEGER)', error: /Database objects differ/ },
  { name: 'macro', sql: 'CREATE MACRO unexpected_stats() AS 1', error: /Functions differ/ },
  {
    name: 'view in another schema',
    sql: 'CREATE SCHEMA unexpected; CREATE VIEW unexpected.stats AS SELECT 1 AS value',
    error: /Database objects differ/,
  },
  {
    name: 'macro in another schema',
    sql: 'CREATE SCHEMA unexpected; CREATE MACRO unexpected.stats() AS 1',
    error: /Functions differ/,
  },
  {
    name: 'unreachable unassigned column',
    sql: 'ALTER TABLE fact_team_game_stats ADD COLUMN unassigned_pass_yards INTEGER DEFAULT 0',
    error: /Columns differ/,
  },
]) {
  test(`schema contract rejects an unapproved ${name}`, async () => {
    await withStoredGame(buildClosingGameFixture(), async db => {
      await checkSchemaContract(db);
      await db.run(sql);
      await assert.rejects(checkSchemaContract(db), error);
    });
  });
}
