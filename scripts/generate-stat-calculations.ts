// Compose calculation artifacts; stored representation is generated separately.
import { mkdirSync, readFileSync } from 'node:fs';
import { unassignedMetricEvidence } from './game-stat-reachability.ts';
import { derived, fields, shared, situational, unassigned, unassignedMetrics } from './game-stat-representation.ts';
import { composeStatSql, type SqlComponent } from './game-stat-sql.ts';
import { generated } from './generated-stat-files.ts';

const supportedUnassigned = unassignedMetrics.map(([key]) => key).sort();
if (JSON.stringify(Object.keys(unassignedMetricEvidence).sort()) !== JSON.stringify(supportedUnassigned))
  throw new Error('Reachability evidence must match the approved unassigned representation');

function sql(file: string) {
  return readFileSync(file, 'utf8').trim().replace(/;$/, '');
}
function sqlTemplate(file: string, substitutions: Readonly<Record<string, string>>) {
  return readFileSync(`database/templates/${file}`, 'utf8').replace(/\{\{([A-Z_]+)\}\}/g, (_, name: string) => {
    const value = substitutions[name];
    if (value === undefined) throw new Error(`Unknown calculation substitution: ${name}`);
    return value;
  });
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
    query: sql('database/game-stat-credits.sql'),
    dependencies: [
      'offensive_stat_credits',
      'return_stat_credits',
      'kicking_stat_credits',
      'penalty_stat_credits',
      'defense_stat_credits',
    ],
  },
  game_stat_values: {
    query: sqlTemplate('game-stat-values.sql.template', {
      LONGEST_CASES: longestCases,
      YARD_COLUMNS: yardColumns,
    }),
    dependencies: ['game_stat_credits'],
  },
  game_score_stats: { query: sql('database/team-game-score-stats.sql'), dependencies: [] },
} satisfies Record<string, SqlComponent>;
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
    query: sqlTemplate('calculate-player-game-stats.sql.template', {
      PLAYER_AGGREGATES: playerColumns,
      PLAYER_PARTICIPATION: fields.map(([, column]) => `COALESCE(m.${column}, 0) <> 0`).join(' OR '),
      PLAYER_PROJECTION: fields.map(([, column]) => `       COALESCE(m.${column}, 0) AS ${column}`).join(',\n'),
    }),
  }),
);
generated(
  'database/calculate-team-game-stats.sql',
  composeStatSql({
    components,
    dependencies: ['game_stat_values', 'game_score_stats', 'team_possession_stats', 'team_advancement_stats'],
    query: sqlTemplate('calculate-team-game-stats.sql.template', {
      TEAM_AGGREGATES: teamColumns,
      TEAM_PROJECTION: [...shared, ...unassigned]
        .map(([, column]) => `       COALESCE(m.${column}, 0) AS ${column}`)
        .join(',\n'),
      TEAM_SITUATIONAL: situational
        .map(
          ([, column]) =>
            `       CAST(COALESCE(${['drives', 'drive_start_yards', 'time_of_possession'].includes(column) ? 'p' : 'a'}.${column}, 0) AS INTEGER) AS ${column}`,
        )
        .join(',\n'),
    }),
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
  readFileSync('scripts/templates/game-stats-inventory.md.template', 'utf8').replace('{{INVENTORY}}', inventory),
);
