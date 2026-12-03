import type { GameStatsInput } from './game-stat-contract.ts';
import type { PlayerMetrics } from './game-stat-metrics.ts';
import type { PlayerId, TeamId } from './model.ts';

export type GameStatInput = GameStatsInput;
export type MetricCredit = {
  metric: keyof PlayerMetrics;
  teamId: TeamId;
  playerId: PlayerId | null;
  value: number;
  action: string;
};
