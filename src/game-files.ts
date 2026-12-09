// Game Files: one Game's records as JSON, in the same snake_case rows as the database tables. League DEFAULT's Games
// and simulated Games share this format, so the JSON, TypeScript, and DuckDB representations stay one path.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Event, Game, GameState, Play, Player, PlayerInjury } from './football-entities.ts';
import { type GameRecords, gameRecords } from './game-records.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayerInjuryRow,
  parsePlayRow,
  playerInjuryToRow,
  playToRow,
} from './rows.ts';

const GAME_FILE_SUFFIX = '.game.json';

interface GameFile {
  game: Game;
  plays: readonly Play[];
  events: readonly Event[];
  gameStates: readonly GameState[];
  /** A simulated Game's injuries, with their Weeks out. Absent from Game Files that hold no injury data, like DEFAULT's. */
  injuries?: readonly PlayerInjury[];
}

function list(file: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${file}: expected an array`);
  return value;
}

/** Every Game File under `directory`, in any subfolder, in path order. */
export function listGameFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(GAME_FILE_SUFFIX))
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
}

export function readGameFile(file: string): GameFile {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof data !== 'object' || data === null) throw new TypeError(`${file}: expected a Game File object`);
  return {
    game: parseGameRow(data.game),
    plays: list(file, data.plays).map(parsePlayRow),
    events: list(file, data.events).map(parseEventRow),
    gameStates: list(file, data.gameStates).map(parseGameStateRow),
    ...(data.injuries !== undefined && { injuries: list(file, data.injuries).map(parsePlayerInjuryRow) }),
  };
}

/** Writes `<directory>/<gameId>.game.json`, with `source` describing where the records came from. */
export function writeGameFile(directory: string, records: GameFile, options: { source?: string } = {}): string {
  const file = join(directory, `${records.game.gameId}${GAME_FILE_SUFFIX}`);
  mkdirSync(dirname(file), { recursive: true });
  const rows = {
    ...(options.source !== undefined && { source: options.source }),
    game: gameToRow(records.game),
    plays: records.plays.map(playToRow),
    events: records.events.map(eventToRow),
    gameStates: records.gameStates.map(gameStateToRow),
    ...(records.injuries && { injuries: records.injuries.map(playerInjuryToRow) }),
  };
  writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`);
  return file;
}

/** The Game File of a Game's records and, for a simulated Game, its injuries; the inverse of `gameFileRecords`. */
export function toGameFile(records: GameRecords, injuries?: readonly PlayerInjury[]): GameFile {
  return {
    game: records.game,
    plays: records.plays,
    events: records.events,
    gameStates: records.states,
    ...(injuries && { injuries }),
  };
}

/** A Game File's records for validation and stats. A file holds no Period lengths, so those checks are skipped. */
export function gameFileRecords(file: GameFile, players: readonly Player[]): GameRecords {
  const { game, plays, events, gameStates } = file;
  return gameRecords({
    game,
    plays,
    events,
    states: gameStates,
    players: players.filter(
      player =>
        player.seasonId === game.seasonId && (player.teamId === game.homeTeamId || player.teamId === game.awayTeamId),
    ),
    periodSeconds: null,
  });
}
