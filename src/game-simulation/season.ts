import { type SimulatedGame, type SimulationSettings, simulateGame } from './game-loop.ts';
import type { SeasonData } from './pre-game.ts';

/**
 * Simulates every Scheduled Game of a Season in Week order for one League. Each Game takes its Scheduled Game's ID,
 * and its draws depend only on the seed and that Scheduled Game.
 */
export function simulateSeason(input: {
  data: SeasonData;
  seed: number;
  settings: SimulationSettings;
}): SimulatedGame[] {
  const schedule = [...input.data.scheduledGames].sort(
    (a, b) => a.week - b.week || a.scheduledGameId.localeCompare(b.scheduledGameId),
  );
  return schedule.map(scheduledGame =>
    simulateGame({ scheduledGame, players: input.data.players, seed: input.seed, settings: input.settings }),
  );
}
