import type { PlayerInjury } from '../football-entities.ts';
import { type CompletedGame, type SimulationSettings, simulateGame } from './game-loop.ts';
import type { SeasonData } from './pre-game.ts';

/**
 * Simulates every Scheduled Game of a Season in Week order for one League, carrying injuries: each Game sees the
 * injuries of the Weeks before it, so a hurt Player sits out the Weeks his injury lasts. Each Game takes its Scheduled
 * Game's ID, and its draws depend only on the seed and that Scheduled Game. `onGame` sees each Game as it completes.
 */
export function simulateSeason(input: {
  data: SeasonData;
  seed: number;
  settings: SimulationSettings;
  onGame?: (game: CompletedGame) => void;
}): CompletedGame[] {
  const schedule = [...input.data.scheduledGames].sort(
    (a, b) => a.week - b.week || a.scheduledGameId.localeCompare(b.scheduledGameId),
  );
  const injuries: PlayerInjury[] = [];
  const games: CompletedGame[] = [];
  for (const scheduledGame of schedule) {
    const game = simulateGame({
      scheduledGame,
      players: input.data.players,
      seed: input.seed,
      settings: input.settings,
      injuries,
    });
    games.push(game);
    input.onGame?.(game);
    injuries.push(...game.records.injuries);
  }
  return games;
}
