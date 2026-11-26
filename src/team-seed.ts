import { parseTeamRow, teamToRow } from './rows.ts';
import type { TeamRow } from './rows.ts';

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export function validateTeamSeed(input: unknown): TeamRow[] {
  if (!isUnknownArray(input) || input.length !== 32) throw new TypeError('Expected 32 Teams');
  const teams = input.map(value => teamToRow(parseTeamRow(value)));
  for (const values of [teams.map(team => team.team_id), teams.map(team => team.short_name), teams.map(team => team.team_name.toLowerCase())]) {
    if (new Set(values).size !== teams.length) throw new TypeError('Duplicate Team in seed data');
  }
  return teams;
}
