// Simulate a whole Season for one League and store it: one Game File per Game under local-only/simulated/<league>/,
// then the League's Games and stats in local-only/nonstop.duckdb, loaded from those files. Running it again with the
// same seed replaces the League with identical Games.
// Usage: npm run sim:season -- --league SIM1 [--seed N]
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import type { LeagueId } from '../src/football-entities.ts';
import { writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, simulateSeason } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { replaceLeagueGames } from '../src/league-games.ts';

const DATABASE = 'local-only/nonstop.duckdb';
const { values } = parseArgs({ options: { league: { type: 'string' }, seed: { type: 'string', default: '1' } } });
const leagueId = values.league;
// The schema's League ID pattern; DEFAULT holds the legacy Games.
if (!leagueId || !/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(leagueId) || leagueId === 'DEFAULT') {
  console.error('Expected --league with a new League ID such as SIM1');
  process.exit(1);
}
const seed = Number(values.seed);
const started = performance.now();
const data = loadSeasonData();
const directory = join('local-only/simulated', leagueId);
const instance = await DuckDBInstance.create(DATABASE);
const connection = await instance.connect();
try {
  const games = simulateSeason({
    data,
    seed,
    settings: { leagueId: leagueId as LeagueId, periodSeconds: 900 },
  });
  rmSync(directory, { recursive: true, force: true });
  for (const { records } of games)
    writeGameFile(
      directory,
      { game: records.game, plays: records.plays, events: records.events ?? [], gameStates: records.states },
      { source: `simulated, seed ${seed}` },
    );
  const loaded = await replaceLeagueGames(connection, { leagueId, seasonId: data.seasonId, directory });
  await checkStoredDatabase(connection, calculateGameStats);
  console.log(
    `${leagueId}: ${games.length} Games simulated with seed ${seed}, ${loaded} stored from ${directory} ` +
      `(${games[0]?.records.game.gameId} to ${games.at(-1)?.records.game.gameId}) in ` +
      `${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
} finally {
  connection.closeSync();
  instance.closeSync();
}
