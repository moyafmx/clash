import type { GameRecords } from './game-records.ts';
import type { PlayerGameStats, TeamGameStats } from './model.ts';

export type GameStatsInput = GameRecords;
export interface GameStatsResult {
  players: PlayerGameStats[];
  teams: TeamGameStats[];
}
export type GameStatsCalculator = (input: GameStatsInput) => GameStatsResult | Promise<GameStatsResult>;
