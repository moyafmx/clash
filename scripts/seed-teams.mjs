import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateTeamSeed } from '../src/team-seed.ts';

const input = JSON.parse(readFileSync(new URL('../data/teams.json', import.meta.url), 'utf8'));
const teams = validateTeamSeed(input);
const database = process.argv[2] ?? fileURLToPath(new URL('../database/nonstop.duckdb', import.meta.url));
const loader = fileURLToPath(new URL('./seed_teams.py', import.meta.url));
const result = spawnSync('python3', [loader, database], { input: JSON.stringify(teams), encoding: 'utf8' });
if (result.error) throw result.error;
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) process.exitCode = 1;
