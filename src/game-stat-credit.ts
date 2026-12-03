import type { checkGameRecords } from './game-records.ts';
import type { PlayerMetrics } from './game-stat-metrics.ts';
import type { PlayerId, TeamId } from './model.ts';

export type GameStatInput = Parameters<typeof checkGameRecords>[0];
export type MetricCredit = {
  metric: keyof PlayerMetrics;
  teamId: TeamId;
  playerId: PlayerId | null;
  value: number;
  action: string;
};
