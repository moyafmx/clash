// Load translated Games (one `*.new-format.json` file per Game, in any subfolder) into a database
// that already holds their Season, League, Scheduled Games and Players, then calculate their
// Player and Team Game Stats with the standalone SQL. Every row goes through the Clash row parsers.
// The caller validates the result with checkStoredDatabase.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayRow,
  playToRow,
} from '../src/rows.ts';

export const TRANSLATED_GAMES = 'local-only/legacy-translation/translated';

function gameFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.new-format.json'))
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
}

function list(file: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${file}: expected an array`);
  return value;
}

/** Load every translated Game under `directory`; returns the number of Games loaded. */
export async function loadTranslatedGames(connection: DuckDBConnection, directory: string): Promise<number> {
  const tables: Record<string, unknown[]> = { dim_games: [], fact_plays: [], fact_events: [], fact_game_states: [] };
  const files = gameFiles(directory);
  for (const file of files) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    tables.dim_games.push(gameToRow(parseGameRow(data.game)));
    tables.fact_plays.push(...list(file, data.plays).map(row => playToRow(parsePlayRow(row))));
    tables.fact_events.push(...list(file, data.events).map(row => eventToRow(parseEventRow(row))));
    tables.fact_game_states.push(...list(file, data.gameStates).map(row => gameStateToRow(parseGameStateRow(row))));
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
