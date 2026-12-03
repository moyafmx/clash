// Generate stored statistics definitions independently of calculation implementations.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import type { PlayerMetrics } from '../src/game-stat-metrics.ts';

// Stored statistics fields. Calculation policies and reachability evidence do not select this shape.
export const fields = [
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
export const shared = fields.filter(([, , , team]) => team);
export const unassignedMetrics = shared.filter(([key]) => ['penalties', 'penaltyYards', 'safeties'].includes(key));
export const unassigned = unassignedMetrics.map(
  ([key, column, kind]) =>
    [
      `unassigned${key[0].toUpperCase()}${key.slice(1)}`,
      `unassigned_${column}`,
      kind,
      true,
    ] satisfies (typeof fields)[number],
);
export const situational = [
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
export const derived = [
  ['netPassYards', 'net_pass_yards', 'yards', true],
  ['totalYards', 'total_yards', 'yards', true],
  ['turnovers', 'turnovers', 'count', true],
  ...situational,
] satisfies typeof fields;
export const teamFields = [...shared, ...unassigned, ...derived];

/** Exceptional stored metrics need a validated witness, not just a nullable Player reference. */
export const unassignedMetricEvidence = {
  penalties: {
    reason: 'An accepted Team foul counts even though it names no individual Player.',
    validation:
      'parseEvent requires Team-foul flags to omit Players; checkPenaltyGroups validates accepted enforcement.',
    witness: 'unnamed-accepted-foul',
  },
  penaltyYards: {
    reason: 'Enforcement yards for an accepted unnamed Team foul remain part of the full Team total.',
    validation: 'penaltyAccepted requires numeric enforcement yards; attribution follows its unnamed Team-foul flag.',
    witness: 'unnamed-accepted-foul',
  },
  safeties: {
    reason: 'A blocked-punt recovery can end in a safety without a named responsible final tackler.',
    validation:
      'The blocked-kick branch permits a playerless recovery-ending tackle before safety; only a named final tackler receives Player safety credit.',
    witness: 'blocked-punt-safety',
  },
} satisfies Partial<Record<keyof PlayerMetrics, { reason: string; validation: string; witness: string }>>;

export function generated(file: string, content: string) {
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== content) throw new Error(`Regenerate statistics artifact: ${file}`);
  } else writeFileSync(file, content);
}

if (import.meta.main) {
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
      .map(
        ([, column, kind]) => `    ${column} integer NOT NULL${kind === 'count' ? ` CHECK (${column} >= 0)` : ''},\n`,
      )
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
}
