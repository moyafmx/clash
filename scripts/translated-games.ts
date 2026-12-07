// Load translated Games (one `*.new-format.json` file per Game, in any subfolder) into a database
// that already holds their Season, League, Scheduled Games and Players, then calculate their
// Player and Team Game Stats with the standalone SQL. Every row goes through the Clash row parsers.
// The caller validates the result with checkStoredDatabase.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import { listGameFiles, readGameFile } from '../src/game-files.ts';
import { eventToRow, gameStateToRow, gameToRow, playToRow } from '../src/rows.ts';

export const TRANSLATED_GAMES = 'local-only/legacy-translation/translated';

/** Load every translated Game under `directory`; returns the number of Games loaded. */
export async function loadTranslatedGames(connection: DuckDBConnection, directory: string): Promise<number> {
  const tables: Record<string, unknown[]> = { dim_games: [], fact_plays: [], fact_events: [], fact_game_states: [] };
  const files = listGameFiles(directory);
  for (const file of files) {
    const records = readGameFile(file);
    tables.dim_games.push(gameToRow(records.game));
    tables.fact_plays.push(...records.plays.map(playToRow));
    tables.fact_events.push(...records.events.map(eventToRow));
    tables.fact_game_states.push(...records.gameStates.map(gameStateToRow));
  }
  if (!files.length) return 0;
  const staging = mkdtempSync(join(tmpdir(), 'clash-games-'));
  try {
    for (const [table, rows] of Object.entries(tables)) {
      const file = join(staging, `${table}.json`);
      writeFileSync(file, rows.map(row => JSON.stringify(row)).join('\n'));
      await connection.run(
        `INSERT INTO ${table} BY NAME SELECT * FROM read_json_auto(?, format = 'newline_delimited', sample_size = -1)`,
        [file],
      );
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  for (const [table, sql] of [
    ['fact_player_game_stats', 'calculate-player-game-stats.sql'],
    ['fact_team_game_stats', 'calculate-team-game-stats.sql'],
  ]) {
    const query = readFileSync(join('sql/stats', sql), 'utf8').trim().replace(/;$/, '');
    await connection.run(`INSERT INTO ${table} BY NAME ${query}`);
  }
  return files.length;
}
