// Write the stored statistics catalog in src/game-stat-metrics.ts into the schema's metric columns and the logical
// data model, independently of calculation implementations.
import { readFileSync, writeFileSync } from 'node:fs';
import { derived, fields, teamFields, teamOnly } from '../src/game-stat-metrics.ts';

export function generated(file: string, content: string) {
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== content) throw new Error(`Regenerate statistics artifact: ${file}`);
  } else writeFileSync(file, content);
}

if (import.meta.main) {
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
  let schema = readFileSync('sql/schema.sql', 'utf8');
  for (const [name, list, key] of [
    ['player-game-metrics', fields, '    PRIMARY KEY (game_id, player_id),'],
    ['team-game-metrics', teamFields, '    PRIMARY KEY (game_id, team_id),'],
  ] as const) {
    const columns = list
      .map(
        ([, column, kind]) => `    ${column} integer NOT NULL${kind === 'count' ? ` CHECK (${column} >= 0)` : ''},\n`,
      )
      .join('');
    schema = block(schema, name, columns, key);
  }

  generated('sql/schema.sql', schema);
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
        rush_touchdowns_40_plus: 1,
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
        `${before}${JSON.stringify({ ...JSON.parse(json), ...properties }, null, 2)}${after}`,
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
          `| ${key} | ${column} | ${kind === 'count' ? 'Nonnegative integer' : 'Signed integer'} | ${team ? 'Sum of Player totals' : 'Player only'} |`,
      )
      .join('\n') +
    '\n' +
    teamOnly
      .map(
        ([key, column]) =>
          `| ${key} | ${column} | Nonnegative integer | Team only; every accepted foul against the Team |`,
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
}
