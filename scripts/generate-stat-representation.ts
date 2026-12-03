// Generate stored statistics definitions independently of calculation implementations.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { derived, fields, teamFields, unassigned, unassignedMetrics } from './game-stat-representation.ts';
import { generated } from './generated-stat-files.ts';

const typeFields = (list: typeof fields) => list.map(([key]) => `  ${key}: number;`).join('\n');
const rowFields = (list: typeof fields) => list.map(([, column]) => `  ${column}: number;`).join('\n');
const validation = (list: typeof fields) =>
  list
    .map(
      ([key, , kind]) => `  const ${key} = data.${key};
  if (!integer(${key}, ${kind === 'count' ? 0 : -2147483648})) throw new TypeError('Invalid game metric: ${key}');`,
    )
    .join('\n');
const substitutions: Record<string, string> = {
  PLAYER_FIELDS: typeFields(fields),
  TEAM_FIELDS: typeFields(teamFields),
  PLAYER_COLUMNS: rowFields(fields),
  TEAM_COLUMNS: rowFields(teamFields),
  ZERO_FIELDS: fields.map(([key]) => `    ${key}: 0,`).join('\n'),
  PLAYER_TO_ROW: fields.map(([key, column]) => `    ${column}: stats.${key},`).join('\n'),
  TEAM_TO_ROW: teamFields.map(([key, column]) => `    ${column}: stats.${key},`).join('\n'),
  PLAYER_FROM_ROW: fields.map(([key, column]) => `    ${key}: data.${column},`).join('\n'),
  TEAM_FROM_ROW: teamFields.map(([key, column]) => `    ${key}: data.${column},`).join('\n'),
  PLAYER_VALIDATION: validation(fields),
  TEAM_VALIDATION: validation(teamFields),
  PLAYER_RESULT: fields.map(([key]) => `    ${key},`).join('\n'),
  TEAM_RESULT: teamFields.map(([key]) => `    ${key},`).join('\n'),
};
const body = readFileSync('scripts/templates/game-stat-representation.ts.template', 'utf8').replace(
  /\{\{([A-Z_]+)\}\}/g,
  (_, name: string) => {
    const value = substitutions[name];
    if (value === undefined) throw new Error(`Unknown representation substitution: ${name}`);
    return value;
  },
);
const formatted = spawnSync('node_modules/.bin/biome', ['format', '--stdin-file-path=src/game-stat-metrics.ts'], {
  input: body,
  encoding: 'utf8',
});
if (formatted.status !== 0) throw new Error(formatted.stderr);
generated('src/game-stat-metrics.ts', formatted.stdout);
function block(text: string, name: string, content: string, before: string): string {
  const start = `    -- BEGIN ${name}\n`;
  const end = `    -- END ${name}\n`;
  const section = start + content + end;
  const index = text.indexOf(start);
  if (index !== -1 && text.indexOf(end, index) === -1) throw new Error(`Missing ${name} terminator`);
  return index === -1
    ? text.replace(before, section + before)
    : text.slice(0, index) + section + text.slice(text.indexOf(end, index) + end.length);
}
let schema = readFileSync('database/schema.sql', 'utf8');
for (const [name, list, key] of [
  ['player-game-metrics', fields, '    PRIMARY KEY (game_id, player_id),'],
  ['team-game-metrics', teamFields, '    PRIMARY KEY (game_id, team_id),'],
] satisfies [string, typeof fields, string][]) {
  const columns = list
    .map(([, column, kind]) => `    ${column} integer NOT NULL${kind === 'count' ? ` CHECK (${column} >= 0)` : ''},\n`)
    .join('');
  schema = block(schema, name, columns, key);
}

generated('database/schema.sql', schema);
let logical = readFileSync('docs/design/LOGICAL-DATA-MODEL.md', 'utf8');
for (const [type, properties] of [
  ['PlayerGameStats', Object.fromEntries(fields.map(([, column]) => [column, 0]))],
  [
    'TeamGameStats',
    {
      ...Object.fromEntries(teamFields.map(([, column]) => [column, 0])),
      rush_attempts: 1,
      rush_yards: 80,
      rush_touchdowns: 1,
      rush_long: 80,
      total_yards: 80,
      kick_returns: 1,
      kick_return_yards: 20,
      kick_return_long: 20,
      xp_attempts: 1,
      xp_made: 1,
      kickoffs: 1,
      kickoff_yards: 65,
      tackles_solo: 2,
      first_downs: 1,
      first_downs_rush: 1,
      drives: 1,
      drive_start_yards: 20,
      time_of_possession: 15,
    },
  ],
] satisfies [string, Record<string, number | null>][]) {
  const pattern = new RegExp(`(<!-- model-example: ${type} -->\\s*\x60\x60\x60json\\n)([\\s\\S]*?)(\\n\x60\x60\x60)`);
  logical = logical.replace(
    pattern,
    (_match, before: string, json: string, after: string) =>
      `${before}${JSON.stringify({ ...Object.fromEntries(Object.entries(JSON.parse(json)).filter(([key]) => !key.startsWith('unassigned_') || unassigned.some(([, column]) => column === key))), ...properties }, null, 2)}${after}`,
  );
}
const propertyStart = '<!-- BEGIN metric-property-table -->\n';
const propertyEnd = '<!-- END metric-property-table -->';
const propertyIndex = logical.indexOf(propertyStart);
const propertyEndIndex = logical.indexOf(propertyEnd, propertyIndex);
if (propertyIndex === -1 || propertyEndIndex === -1) throw new Error('Missing metric property table markers');
const propertyTable =
  '| Property | SQL and JSON | Value | Team representation |\n| --- | --- | --- | --- |\n' +
  fields
    .map(
      ([key, column, kind, team]) =>
        `| ${key} | ${column} | ${kind === 'count' ? 'Nonnegative integer' : 'Signed integer'} | ${team ? (unassignedMetrics.some(([candidate]) => candidate === key) ? 'Full total and explicit unassigned property' : 'Full total; assigned Player credit only') : 'Player only'} |`,
    )
    .join('\n') +
  '\n' +
  derived
    .map(
      ([key, column, kind]) =>
        `| ${key} | ${column} | ${kind === 'count' ? 'Nonnegative integer' : 'Signed integer'} | Derived Team total only |`,
    )
    .join('\n') +
  '\n';
logical = `${logical.slice(0, propertyIndex)}${propertyStart}${propertyTable}${propertyEnd}${logical.slice(propertyEndIndex + propertyEnd.length)}`;
generated('docs/design/LOGICAL-DATA-MODEL.md', logical);
