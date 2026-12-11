// Simulate a whole Season for one League and store it: one Game File per Game under local-only/simulated/<league>/,
// or data/leagues/DEFAULT/ for League DEFAULT, which npm run db:rebuild reloads, then the League's Games and stats in
// local-only/nonstop.duckdb, loaded from those files. Running it again with the
// same seed replaces the League with identical Games.
// Usage: npm run sim:season -- --league SIM1 [--seed N]
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DuckDBInstance } from '@duckdb/node-api';
import { isLeagueId } from '../src/football-entities.ts';
import { toGameFile, writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, simulateSeason } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { replaceLeagueGames } from '../src/league-games.ts';
import { DATABASE } from './database-backup.ts';

const { values } = parseArgs({ options: { league: { type: 'string' }, seed: { type: 'string', default: '1' } } });
const leagueId = values.league;
// The schema's League ID pattern.
if (!isLeagueId(leagueId)) {
  console.error('Expected --league with a League ID such as SIM1 or DEFAULT');
  process.exit(1);
}
const seed = Number(values.seed);
const started = performance.now();
const data = loadSeasonData();
const directory = leagueId === 'DEFAULT' ? 'data/leagues/DEFAULT' : join('local-only/simulated', leagueId);
const instance = await DuckDBInstance.create(DATABASE);
const connection = await instance.connect();
try {
  const games = simulateSeason({
    data,
    seed,
    settings: { leagueId },
  });
  rmSync(directory, { recursive: true, force: true });
  for (const { records, injuries } of games)
    writeGameFile(directory, toGameFile(records, injuries), { source: `simulated, seed ${seed}` });
  const loaded = await replaceLeagueGames(
    connection,
    { leagueId, seasonId: data.seasonId, directory },
    calculateGameStats,
  );
  console.log(
    `${leagueId}: ${games.length} Games simulated with seed ${seed}, ${loaded} stored from ${directory} ` +
      `(${games[0]?.records.game.gameId} to ${games.at(-1)?.records.game.gameId}) in ` +
      `${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
} finally {
  connection.closeSync();
  instance.closeSync();
}
