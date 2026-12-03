// Regenerate repeated Game metric structures; calculation rules are authored separately.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { unassignedMetricEvidence } from './game-stat-reachability.ts';
import { composeStatSql, type SqlComponent } from './game-stat-sql.ts';

const fields = [
  ['passAttempts', 'pass_attempts', 'count', true],
  ['passCompletions', 'pass_completions', 'count', true],
  ['passYards', 'pass_yards', 'yards', true],
  ['passTouchdowns', 'pass_touchdowns', 'count', true],
  ['interceptionsThrown', 'interceptions_thrown', 'count', true],
  ['passLong', 'pass_long', 'long', true],
  ['sacked', 'sacked', 'count', true],
  ['sackedYards', 'sacked_yards', 'count', true],
  ['targets', 'targets', 'count', false],
  ['receptions', 'receptions', 'count', false],
  ['receivingYards', 'receiving_yards', 'yards', false],
  ['receivingTouchdowns', 'receiving_touchdowns', 'count', false],
  ['receivingLong', 'receiving_long', 'long', false],
  ['rushAttempts', 'rush_attempts', 'count', true],
  ['rushYards', 'rush_yards', 'yards', true],
  ['rushTouchdowns', 'rush_touchdowns', 'count', true],
  ['rushLong', 'rush_long', 'long', true],
  ['fumbles', 'fumbles', 'count', true],
  ['fumblesLost', 'fumbles_lost', 'count', true],
  ['kickReturns', 'kick_returns', 'count', true],
  ['kickReturnYards', 'kick_return_yards', 'yards', true],
  ['kickReturnTouchdowns', 'kick_return_touchdowns', 'count', true],
  ['kickReturnLong', 'kick_return_long', 'long', true],
  ['puntReturns', 'punt_returns', 'count', true],
  ['puntReturnYards', 'punt_return_yards', 'yards', true],
  ['puntReturnTouchdowns', 'punt_return_touchdowns', 'count', true],
  ['puntReturnLong', 'punt_return_long', 'long', true],
  ['interceptionReturnYards', 'interception_return_yards', 'yards', true],
  ['interceptionReturnTouchdowns', 'interception_return_touchdowns', 'count', true],
  ['interceptionReturnLong', 'interception_return_long', 'long', true],
  ['fumbleReturns', 'fumble_returns', 'count', true],
  ['fumbleReturnYards', 'fumble_return_yards', 'yards', true],
  ['fumbleReturnTouchdowns', 'fumble_return_touchdowns', 'count', true],
  ['fumbleReturnLong', 'fumble_return_long', 'long', true],
  ['fieldGoalReturns', 'field_goal_returns', 'count', true],
  ['fieldGoalReturnYards', 'field_goal_return_yards', 'yards', true],
  ['fieldGoalReturnTouchdowns', 'field_goal_return_touchdowns', 'count', true],
  ['fieldGoalReturnLong', 'field_goal_return_long', 'long', true],
  ['fgAttempts0To19', 'fg_attempts_0_19', 'count', true],
  ['fgMade0To19', 'fg_made_0_19', 'count', true],
  ['fgAttempts20To29', 'fg_attempts_20_29', 'count', true],
  ['fgMade20To29', 'fg_made_20_29', 'count', true],
  ['fgAttempts30To39', 'fg_attempts_30_39', 'count', true],
  ['fgMade30To39', 'fg_made_30_39', 'count', true],
  ['fgAttempts40To49', 'fg_attempts_40_49', 'count', true],
  ['fgMade40To49', 'fg_made_40_49', 'count', true],
  ['fgAttempts50Plus', 'fg_attempts_50_plus', 'count', true],
  ['fgMade50Plus', 'fg_made_50_plus', 'count', true],
  ['fgBlocked', 'fg_blocked', 'count', true],
  ['fgLong', 'fg_long', 'long', true],
  ['xpAttempts', 'xp_attempts', 'count', true],
  ['xpMade', 'xp_made', 'count', true],
  ['kickoffs', 'kickoffs', 'count', true],
  ['kickoffYards', 'kickoff_yards', 'yards', true],
  ['kickoffTouchbacks', 'kickoff_touchbacks', 'count', true],
  ['onsideKicks', 'onside_kicks', 'count', true],
  ['onsideKicksRecovered', 'onside_kicks_recovered', 'count', true],
  ['punts', 'punts', 'count', true],
  ['puntYards', 'punt_yards', 'yards', true],
  ['puntLong', 'punt_long', 'long', true],
  ['puntsInside20', 'punts_inside_20', 'count', true],
  ['puntTouchbacks', 'punt_touchbacks', 'count', true],
  ['puntsBlocked', 'punts_blocked', 'count', true],
  ['fairCatches', 'fair_catches', 'count', true],
  ['penalties', 'penalties', 'count', true],
  ['penaltyYards', 'penalty_yards', 'count', true],
  ['tacklesSolo', 'tackles_solo', 'count', true],
  ['tacklesAssisted', 'tackles_assisted', 'count', true],
  ['tacklesForLoss', 'tackles_for_loss', 'count', true],
  ['sacks', 'sacks', 'count', true],
  ['interceptions', 'interceptions', 'count', true],
  ['forcedFumbles', 'forced_fumbles', 'count', true],
  ['fumbleRecoveries', 'fumble_recoveries', 'count', true],
  ['safeties', 'safeties', 'count', true],
] satisfies [string, string, 'count' | 'yards' | 'long', boolean][];
const shared = fields.filter(([, , , team]) => team);
const unassignedMetrics = shared.filter(([key]) => Object.hasOwn(unassignedMetricEvidence, key));
for (const key of Object.keys(unassignedMetricEvidence)) {
  if (!shared.some(([candidate]) => candidate === key))
    throw new Error(`Reachability evidence requires a shared metric: ${key}`);
}
const unassigned = unassignedMetrics.map(
  ([key, column, kind]) =>
    [
      `unassigned${key[0].toUpperCase()}${key.slice(1)}`,
      `unassigned_${column}`,
      kind,
      true,
    ] satisfies (typeof fields)[number],
);
const situational = [
  ['firstDowns', 'first_downs', 'count', true],
  ['firstDownsRush', 'first_downs_rush', 'count', true],
  ['firstDownsPass', 'first_downs_pass', 'count', true],
  ['firstDownsPenalty', 'first_downs_penalty', 'count', true],
  ['thirdDownAttempts', 'third_down_attempts', 'count', true],
  ['thirdDownConversions', 'third_down_conversions', 'count', true],
  ['fourthDownAttempts', 'fourth_down_attempts', 'count', true],
  ['fourthDownConversions', 'fourth_down_conversions', 'count', true],
  ['twoPointAttempts', 'two_point_attempts', 'count', true],
  ['twoPointMade', 'two_point_made', 'count', true],
  ['drives', 'drives', 'count', true],
  ['driveStartYards', 'drive_start_yards', 'count', true],
  ['timeOfPossession', 'time_of_possession', 'count', true],
] satisfies typeof fields;
const derived = [
  ['netPassYards', 'net_pass_yards', 'yards', true],
  ['totalYards', 'total_yards', 'yards', true],
  ['turnovers', 'turnovers', 'count', true],
  ...situational,
] satisfies typeof fields;
const teamFields = [...shared, ...unassigned, ...derived];
const typeFields = (list: typeof fields) => list.map(([key]) => `  ${key}: number;`).join('\n');
const rowFields = (list: typeof fields) => list.map(([, column]) => `  ${column}: number;`).join('\n');
const keys = (list: typeof fields) => list.map(([key]) => `'${key}'`).join(', ');
const body = `// Generated by scripts/generate-game-stat-metrics.ts; edit its field list and rerun.\n\nexport interface PlayerMetrics {\n${typeFields(fields)}\n}\nexport interface TeamMetrics {\n${typeFields(teamFields)}\n}\nexport interface PlayerMetricRow {\n${rowFields(fields)}\n}\nexport interface TeamMetricRow {\n${rowFields(teamFields)}\n}\nexport const yardLongMetrics: Partial<Record<keyof PlayerMetrics, keyof PlayerMetrics>> = { ${fields
  .filter(
    ([key, , kind]) => kind === 'long' && fields.some(([candidate]) => candidate === key.replace(/Long$/, 'Yards')),
  )
  .map(([key]) => `${key.replace(/Long$/, 'Yards')}: '${key}'`)
  .join(
    ', ',
  )} };\nexport const directLongMetrics: readonly (keyof PlayerMetrics)[] = ['fgLong'];\nexport function emptyPlayerMetrics(): PlayerMetrics {\n  return { ${fields.map(([key]) => `${key}: 0`).join(', ')} };\n}\nexport function playerMetricsToRow(stats: PlayerMetrics): PlayerMetricRow {\n  return { ${fields.map(([key, column]) => `${column}: stats.${key}`).join(', ')} };\n}\nexport function teamMetricsToRow(stats: TeamMetrics): TeamMetricRow {\n  return { ${teamFields.map(([key, column]) => `${column}: stats.${key}`).join(', ')} };\n}\nexport function playerMetricsFromRow(data: Record<string, unknown>): Record<string, unknown> {\n  return { ${fields.map(([key, column]) => `${key}: data.${column}`).join(', ')} };\n}\nexport function teamMetricsFromRow(data: Record<string, unknown>): Record<string, unknown> {\n  return { ${teamFields.map(([key, column]) => `${key}: data.${column}`).join(', ')} };\n}\nfunction integer(value: unknown, min: number): value is number {\n  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= 2147483647;\n}\nexport function parsePlayerMetrics(data: Record<string, unknown>): PlayerMetrics {\n${fields.map(([key, , kind]) => `  const ${key} = data.${key};\n  if (!integer(${key}, ${kind === 'count' ? 0 : -2147483648})) throw new TypeError('Invalid game metric: ${key}');`).join('\n')}\n  return { ${keys(fields).replaceAll("'", '')} };\n}\nexport function parseTeamMetrics(data: Record<string, unknown>): TeamMetrics {\n${teamFields.map(([key, , kind]) => `  const ${key} = data.${key};\n  if (!integer(${key}, ${kind === 'count' ? 0 : -2147483648})) throw new TypeError('Invalid game metric: ${key}');`).join('\n')}\n  return { ${keys(teamFields).replaceAll("'", '')} };\n}\nexport function teamMetricTotals(total: PlayerMetrics, unassigned: PlayerMetrics): Omit<TeamMetrics, ${keys(situational).replaceAll(', ', ' | ')}> {\n  return {\n${shared.map(([key]) => `    ${key}: total.${key},`).join('\n')}\n${unassignedMetrics.map(([key]) => `    unassigned${key[0].toUpperCase()}${key.slice(1)}: unassigned.${key},`).join('\n')}\n    netPassYards: total.passYards - total.sackedYards,\n    totalYards: total.passYards - total.sackedYards + total.rushYards,\n    turnovers: total.interceptionsThrown + total.fumblesLost,\n  };\n}\n`;
function generated(file: string, content: string) {
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== content) throw new Error(`Regenerate Game metric structures: ${file}`);
  } else writeFileSync(file, content);
}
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

function sql(file: string) {
  return readFileSync(file, 'utf8').trim().replace(/;$/, '');
}
const longestCases = fields
  .filter(([key, , kind]) => kind === 'long' && key !== 'fgLong')
  .map(([, column]) => `WHEN '${column.replace(/_long$/, '_yards')}' THEN '${column}'`)
  .join(' ');
const yardColumns = fields
  .filter(([key, , kind]) => kind === 'long' && key !== 'fgLong')
  .map(([, column]) => `'${column.replace(/_long$/, '_yards')}'`)
  .join(', ');
const components = {
  offensive_stat_credits: { query: sql('database/offensive-stat-credits.sql'), dependencies: [] },
  return_stat_credits: { query: sql('database/return-stat-credits.sql'), dependencies: [] },
  kicking_stat_credits: { query: sql('database/kicking-stat-credits.sql'), dependencies: [] },
  accepted_fouls: { query: sql('database/accepted-fouls.sql'), dependencies: [] },
  penalty_stat_credits: { query: sql('database/penalty-stat-credits.sql'), dependencies: ['accepted_fouls'] },
  defense_stat_credits: { query: sql('database/defense-stat-credits.sql'), dependencies: [] },
  team_possession_stats: { query: sql('database/team-possession-stats.sql'), dependencies: [] },
  team_advancement_stats: { query: sql('database/team-advancement-stats.sql'), dependencies: ['accepted_fouls'] },
  game_stat_credits: {
    query: `SELECT game_id, CAST(action_id AS VARCHAR) AS action_id, team_id, player_id, metric, value FROM offensive_stat_credits\nUNION ALL\nSELECT game_id, action_id, team_id, player_id, metric, value FROM return_stat_credits\nUNION ALL\nSELECT game_id, action_id, team_id, player_id, metric, value FROM kicking_stat_credits\nUNION ALL\nSELECT game_id, action_id, team_id, player_id, metric, value FROM penalty_stat_credits\nUNION ALL\nSELECT game_id, action_id, team_id, player_id, metric, value FROM defense_stat_credits`,
    dependencies: [
      'offensive_stat_credits',
      'return_stat_credits',
      'kicking_stat_credits',
      'penalty_stat_credits',
      'defense_stat_credits',
    ],
  },
  game_stat_values: {
    query: `SELECT game_id, team_id, player_id, metric, CASE WHEN metric = 'fg_long' THEN MAX(value) ELSE SUM(value) END AS value\nFROM game_stat_credits\nGROUP BY game_id, team_id, player_id, metric\nUNION ALL\nSELECT game_id, team_id, player_id, CASE metric ${longestCases} END, MAX(value)\nFROM (\n    SELECT game_id, team_id, player_id, action_id, metric, SUM(value) AS value\n    FROM game_stat_credits\n    WHERE metric IN (${yardColumns})\n    GROUP BY game_id, team_id, player_id, action_id, metric\n) action_distances\nGROUP BY game_id, team_id, player_id, metric`,
    dependencies: ['game_stat_credits'],
  },
  game_score_stats: { query: sql('database/team-game-score-stats.sql'), dependencies: [] },
} satisfies Record<string, SqlComponent>;
generated('database/schema.sql', schema);
const playerColumns = fields
  .map(
    ([, column]) =>
      `           CAST(COALESCE(SUM(CASE WHEN metric = '${column}' THEN value END), 0) AS INTEGER) AS ${column}`,
  )
  .join(',\n');
const teamColumns = shared
  .map(
    ([, column, kind]) =>
      `           CAST(COALESCE(${kind === 'long' ? 'MAX' : 'SUM'}(CASE WHEN metric = '${column}' THEN value END), 0) AS INTEGER) AS ${column}`,
  )
  .concat(
    unassignedMetrics.map(
      ([, column]) =>
        `           CAST(COALESCE(SUM(CASE WHEN metric = '${column}' AND player_id IS NULL THEN value END), 0) AS INTEGER) AS unassigned_${column}`,
    ),
  )
  .join(',\n');
generated(
  'database/calculate-player-game-stats.sql',
  composeStatSql({
    components,
    dependencies: ['game_stat_values'],
    query: `WITH metrics AS (\n    SELECT game_id, team_id, player_id,\n${playerColumns}\n    FROM game_stat_values\n    WHERE player_id IS NOT NULL\n    GROUP BY game_id, team_id, player_id\n)\nSELECT g.game_id, p.player_id, g.week, p.team_id,\n       CASE WHEN p.team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END AS opponent_team_id,\n       CASE WHEN ${fields.map(([, column]) => `COALESCE(m.${column}, 0) <> 0`).join(' OR ')} THEN 1 ELSE 0 END AS games_played,\n       CAST(NULL AS INTEGER) AS snaps,\n${fields.map(([, column]) => `       COALESCE(m.${column}, 0) AS ${column}`).join(',\n')}\nFROM dim_games g\nJOIN fact_game_states final ON final.game_id = g.game_id AND final.play_id = 999\nJOIN dim_players p ON p.team_id = g.home_team_id OR p.team_id = g.away_team_id\nLEFT JOIN metrics m ON m.game_id = g.game_id AND m.player_id = p.player_id AND m.team_id = p.team_id\nORDER BY g.game_id, p.player_id;\n`,
  }),
);
generated(
  'database/calculate-team-game-stats.sql',
  composeStatSql({
    components,
    dependencies: ['game_stat_values', 'game_score_stats', 'team_possession_stats', 'team_advancement_stats'],
    query: `WITH metrics AS (\n    SELECT game_id, team_id,\n${teamColumns}\n    FROM game_stat_values\n    GROUP BY game_id, team_id\n)\nSELECT s.*,\n${[...shared, ...unassigned].map(([, column]) => `       COALESCE(m.${column}, 0) AS ${column}`).join(',\n')},\n       COALESCE(m.pass_yards, 0) - COALESCE(m.sacked_yards, 0) AS net_pass_yards,\n       COALESCE(m.pass_yards, 0) - COALESCE(m.sacked_yards, 0) + COALESCE(m.rush_yards, 0) AS total_yards,\n       COALESCE(m.interceptions_thrown, 0) + COALESCE(m.fumbles_lost, 0) AS turnovers,\n${situational.map(([, column]) => `       CAST(COALESCE(${['drives', 'drive_start_yards', 'time_of_possession'].includes(column) ? 'p' : 'a'}.${column}, 0) AS INTEGER) AS ${column}`).join(',\n')}\nFROM game_score_stats s\nLEFT JOIN metrics m ON m.game_id = s.game_id AND m.team_id = s.team_id\nLEFT JOIN team_possession_stats p ON p.game_id = s.game_id AND p.team_id = s.team_id\nLEFT JOIN team_advancement_stats a ON a.game_id = s.game_id AND a.team_id = s.team_id\nJOIN dim_games g ON g.game_id = s.game_id\nORDER BY s.game_id, CASE WHEN s.team_id = g.home_team_id THEN 0 ELSE 1 END;\n`,
  }),
);

const playerExamples = [
  ['offense', 'offensive_stat_credits'],
  ['returns', 'return_stat_credits'],
  ['kicking', 'kicking_stat_credits'],
  ['penalties', 'penalty_stat_credits'],
  ['defense', 'defense_stat_credits'],
];
if (!process.argv.includes('--check')) mkdirSync('database/examples', { recursive: true });
for (const [family, component] of playerExamples) {
  generated(
    `database/examples/${family}.sql`,
    composeStatSql({
      components,
      dependencies: [component],
      query: `SELECT game_id, action_id, team_id, player_id, metric, value FROM ${component}
ORDER BY game_id, action_id, team_id, player_id, metric, value;`,
    }),
  );
}

const possessionColumns = ['drives', 'drive_start_yards', 'time_of_possession'];
const teamExamples = [
  ['scoring', 'game_score_stats', 'SELECT * FROM game_score_stats'],
  [
    'advancement',
    'team_advancement_stats',
    `SELECT game_id, team_id, ${situational
      .filter(([, column]) => !possessionColumns.includes(column))
      .map(([, column]) => `CAST(${column} AS INTEGER) AS ${column}`)
      .join(', ')} FROM team_advancement_stats`,
  ],
  [
    'possession',
    'team_possession_stats',
    `SELECT game_id, team_id, ${possessionColumns.map(column => `CAST(${column} AS INTEGER) AS ${column}`).join(', ')} FROM team_possession_stats`,
  ],
];
for (const [family, component, query] of teamExamples) {
  generated(
    `database/examples/${family}.sql`,
    composeStatSql({
      components,
      dependencies: [component],
      query: `${query} ORDER BY game_id, team_id;`,
    }),
  );
}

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

// Require an explicit formula entry for every catalog metric.
let reference = readFileSync('docs/design/METRIC-REFERENCE.md', 'utf8');
const evidenceStart = '<!-- BEGIN metric-reachability -->';
const evidenceEnd = '<!-- END metric-reachability -->';
const start = reference.indexOf(evidenceStart);
const end = reference.indexOf(evidenceEnd, start);
if (start === -1 || end === -1) throw new Error('Missing Metric Reference reachability markers');
const evidenceTable =
  '| Unassigned property | Why it can occur | Validation and attribution | Executable witness |\n| --- | --- | --- | --- |\n' +
  Object.entries(unassignedMetricEvidence)
    .map(([key, evidence]) => {
      const metric = shared.find(([candidate]) => candidate === key);
      if (!metric) throw new Error(`Unknown shared metric: ${key}`);
      return `| \`unassigned_${metric[1]}\` | ${evidence.reason} | ${evidence.validation} | [${evidence.witness}](../../test/metric-reachability.test.ts) |`;
    })
    .join('\n');
reference =
  reference.slice(0, start) +
  `${evidenceStart}\n${evidenceTable}\n${evidenceEnd}` +
  reference.slice(end + evidenceEnd.length);
generated('docs/design/METRIC-REFERENCE.md', reference);
for (const [, column] of [...fields, ...derived]) {
  if (!reference.includes(`\`${column}\``)) throw new Error(`Missing Metric Reference formula: ${column}`);
}

// Keep a complete review index alongside the executable structural checks.
function evidence(column: string): [string, string] {
  if (['net_pass_yards', 'total_yards', 'turnovers'].includes(column))
    return ['calculate-team-game-stats', 'offensive-game-stats'];
  if (/^(first_down|third_down|fourth_down|two_point)/.test(column))
    return ['examples/advancement', 'advancement-game-stats'];
  if (/^(drives|drive_start_yards|time_of_possession)$/.test(column))
    return ['examples/possession', 'possession-game-stats'];
  if (/^(penalties|penalty_yards)$/.test(column)) return ['examples/penalties', 'penalty-game-stats'];
  if (/^(tackles_|sacks$|interceptions$|forced_fumbles|fumble_recoveries|safeties)/.test(column))
    return ['examples/defense', 'defense-game-stats'];
  if (
    /^(fg_|xp_|kickoffs|kickoff_|onside_|punts$|punt_yards|punt_long|punts_|punt_touchbacks|fair_catches)/.test(column)
  )
    return ['examples/kicking', 'kicking-game-stats'];
  if (/^(kick_return|punt_return|interception_return|fumble_return|field_goal_return)/.test(column))
    return ['examples/returns', 'return-game-stats'];
  return ['examples/offense', 'offensive-game-stats'];
}
const inventory = [...fields, ...unassigned, ...derived]
  .map(([key, column, , team]) => {
    const [query, test] = evidence(column.replace(/^unassigned_/, ''));
    for (const file of [`database/${query}.sql`, `test/${test}.test.ts`]) readFileSync(file, 'utf8');
    return `| ${key} | ${column} | ${key.startsWith('unassigned') ? 'Team unassigned' : fields.some(([candidate]) => candidate === key) ? (team ? (unassignedMetrics.some(([candidate]) => candidate === key) ? 'Player; Team; unassigned' : 'Player; Team') : 'Player') : 'Team only'} | [SQL](../../database/${query}.sql), [tests](../../test/${test}.test.ts) |`;
  })
  .join('\n');
generated(
  'docs/design/GAME-STATS-INVENTORY.md',
  `# Game statistics delivery inventory\n\nGenerated by the metric catalog. Formula definitions and intentional exceptions are in the [Metric Reference](METRIC-REFERENCE.md); properties and complete JSON examples are in the [logical model](LOGICAL-DATA-MODEL.md). Every listed property is checked through generated TypeScript interfaces/parsers, row mappings, SQL schema/projections, and JSON round trips. The calculation links below open complete standalone SELECTs or smaller runnable examples with query-local WITH dependencies; they require no installed statistics helper views. The [SQL usage guide](../../database/README.md) explains source components, generated outputs, direct execution, and regeneration. The tests linked below include independent expected results and real DuckDB comparisons; the integration suite checks combined invariants.\n\nIdentities are gameId/game_id, week, teamId/team_id, opponentTeamId/opponent_team_id, and Player-only playerId/player_id. Participation adds Player-only gamesPlayed/games_played and nullable snaps. Team scores are points, pointsQ1/points_q1, pointsQ2/points_q2, pointsQ3/points_q3, pointsQ4/points_q4, pointsOt/points_ot. See [foundation tests](../../test/game-stats.test.ts) and [scoring SQL example](../../database/examples/scoring.sql).\n\nOnly penalties, penalty yards, and safeties have explicit unassigned properties: unassignedPenalties/unassigned_penalties, unassignedPenaltyYards/unassigned_penalty_yards, and unassignedSafeties/unassigned_safeties. All three are nonnegative nonnull integers. Other shared metrics require named Players or award no credit when a responsible actor is absent. Longest metrics have no unassigned counterpart. Derived offensive totals use full Team inputs in the Team projection query.\n\n| TypeScript | SQL / JSON | Representation | Calculation and verification |\n| --- | --- | --- | --- |\n${inventory}\n`,
);
