// Simulate one League's Season in memory and write its Season Export to local-only/exports/<league>.json, with no
// database and no Game Files. Every Game passes the TypeScript record checks as the simulation calculates its stats; any
// failure stops the command before it writes. The same League and seed write the same file.
// Usage: npm run sim:export -- --league SIM1 [--seed N]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isLeagueId } from '../src/football-entities.ts';
import { loadSeasonData, simulateSeason } from '../src/game-simulation.ts';
import { buildSeasonExport, seasonExportJson } from '../src/season-export.ts';

const DIRECTORY = 'local-only/exports';

const { values } = parseArgs({ options: { league: { type: 'string' }, seed: { type: 'string', default: '1' } } });
const leagueId = values.league;
if (!isLeagueId(leagueId)) {
  console.error('Expected --league with a League ID such as SIM1');
  process.exit(1);
}
const seed = Number(values.seed);
if (!Number.isSafeInteger(seed)) {
  console.error('Expected --seed with a whole number');
  process.exit(1);
}
const started = performance.now();
const data = loadSeasonData();
const games = simulateSeason({ data, seed, settings: { leagueId } });
const text = `${seasonExportJson(buildSeasonExport({ leagueId, seed, data, games }))}\n`;
mkdirSync(DIRECTORY, { recursive: true });
const file = join(DIRECTORY, `${leagueId}.json`);
writeFileSync(file, text);
console.log(
  `${leagueId}: ${games.length} Games simulated with seed ${seed}, exported to ${file} ` +
    `(${(Buffer.byteLength(text) / 1e6).toFixed(1)} MB) in ${((performance.now() - started) / 1000).toFixed(1)} s`,
);
