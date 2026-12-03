import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { DuckDBConnection } from '@duckdb/node-api';

function object(value: unknown): asserts value is Record<string, unknown> {
  assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value), 'Invalid schema contract object');
}
function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9_]*$/.test(value);
}
function identifiers(value: unknown): string[] {
  assert.ok(Array.isArray(value) && value.every(isIdentifier), 'Invalid schema contract identifiers');
  assert.equal(new Set(value).size, value.length, 'Duplicate schema contract identifier');
  return value;
}

export function readSchemaContract() {
  const data: unknown = JSON.parse(readFileSync('database/contracts/schema.json', 'utf8'));
  object(data);
  assert.ok(isIdentifier(data.schema), 'Invalid schema contract schema');
  return {
    schema: data.schema,
    tables: identifiers(data.tables),
    views: identifiers(data.views),
    functions: identifiers(data.functions),
  };
}

export async function checkSchemaContract(connection: DuckDBConnection) {
  const contract = readSchemaContract();
  const objects = (
    await connection.runAndReadAll(
      "SELECT table_schema, table_name, table_type FROM information_schema.tables WHERE table_schema NOT IN ('information_schema', 'pg_catalog') ORDER BY table_schema, table_name",
    )
  ).getRowObjectsJson();
  const expected = [
    ...contract.tables.map(table_name => ({ table_schema: contract.schema, table_name, table_type: 'BASE TABLE' })),
    ...contract.views.map(table_name => ({ table_schema: contract.schema, table_name, table_type: 'VIEW' })),
  ].sort((a, b) => a.table_name.localeCompare(b.table_name));
  assert.deepEqual(objects, expected, 'Database objects differ from the approved schema contract');
  const functions = (
    await connection.runAndReadAll(
      'SELECT DISTINCT schema_name, function_name FROM duckdb_functions() WHERE NOT internal ORDER BY schema_name, function_name',
    )
  ).getRows();
  assert.deepEqual(
    functions,
    [...contract.functions].sort().map(name => [contract.schema, name]),
    'Functions differ from the approved schema contract',
  );
}
