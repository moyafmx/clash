// Rebuild local-only/nonstop.duckdb from sql/schema.sql and the seed files in data/, then reload
// the translated legacy Games from local-only/legacy-translation/translated when that folder exists.
//
// Usage: npm run db:rebuild
//
// The database is built in a temporary file and only replaces the existing one if every
// row loads, so a failed rebuild leaves the old database untouched. Before the swap the old
// database is copied to local-only/nonstop.backup.duckdb, overwriting the previous backup.
// Close any open DuckDB session on the file first.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { loadScheduledGames } from '../src/league-games.ts';
import { replaceDatabase } from './database-backup.ts';
import { loadTranslatedGames, TRANSLATED_GAMES } from './translated-games.ts';

const DATABASE = 'local-only/nonstop.duckdb';
const TEMP = 'local-only/nonstop.rebuild.duckdb';
const BACKUP = 'local-only/nonstop.backup.duckdb';
mkdirSync('local-only', { recursive: true });
const SCHEMA = 'sql/schema.sql';

rmSync(TEMP, { force: true });
rmSync(`${TEMP}.wal`, { force: true });
const instance = await DuckDBInstance.create(TEMP);
const connection = await instance.connect();
try {
  await connection.run(readFileSync(SCHEMA, 'utf8'));
  await connection.run(`INSERT INTO dim_teams BY NAME SELECT * FROM read_json_auto('data/teams.json');
    INSERT INTO dim_seasons VALUES ('2026');
    INSERT INTO dim_leagues VALUES ('DEFAULT', '2026');
    INSERT INTO dim_players BY NAME SELECT '2026' AS season_id, * FROM read_json_auto('data/players.json');`);
  const currentSchedule: unknown = JSON.parse(readFileSync('data/games.json', 'utf8'));
  if (!Array.isArray(currentSchedule)) throw new TypeError('Expected the 2026 schedule to be an array');
  const scheduledGames = currentSchedule.map((game: unknown) => {
    if (typeof game !== 'object' || game === null || !('game_id' in game))
      throw new TypeError('Expected a Game ID in each 2026 schedule entry');
    return { ...game, scheduled_game_id: game.game_id };
  });
  await loadScheduledGames(connection, scheduledGames);
  for (const table of ['dim_teams', 'dim_seasons', 'dim_leagues', 'dim_players', 'dim_scheduled_games']) {
    const [[count]] = (await connection.runAndReadAll(`SELECT count(*) FROM ${table}`)).getRows();
    console.log(`${table}: ${count} seed rows`);
  }
  if (existsSync(TRANSLATED_GAMES)) {
    const games = await loadTranslatedGames(connection, TRANSLATED_GAMES);
    console.log(`reloaded ${games} translated Games from ${TRANSLATED_GAMES}`);
  } else console.log(`no ${TRANSLATED_GAMES} folder: no Games loaded`);
  await checkStoredDatabase(connection, calculateGameStats);
} finally {
  connection.closeSync();
  instance.closeSync();
}
const backup = replaceDatabase({ next: TEMP, target: DATABASE, backup: BACKUP });
console.log(`rebuilt ${DATABASE}`);
console.log(backup ? `previous database saved to ${backup}` : 'no previous database to back up');
