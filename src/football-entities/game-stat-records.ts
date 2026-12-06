import { type PlayerMetrics, parsePlayerMetrics, parseTeamMetrics, type TeamMetrics } from '../game-stat-metrics.ts';
import type { PlayerId, TeamId, Week } from './core.ts';
import { type GameIdentity, isInteger, isPlayerId, isRecord, isTeamId, isWeek, parseGameIdentity } from './shared.ts';

export interface GameStatsIdentity extends GameIdentity {
  week: Week;
  teamId: TeamId;
  opponentTeamId: TeamId;
}
export interface PlayerGameStats extends GameStatsIdentity, PlayerMetrics {
  playerId: PlayerId;
  gamesPlayed: 0 | 1;
  snaps: null;
}
export interface TeamGameStats extends GameStatsIdentity, TeamMetrics {
  points: number;
  pointsQ1: number;
  pointsQ2: number;
  pointsQ3: number;
  pointsQ4: number;
  pointsOt: number;
}

function parseGameStatsIdentity(value: unknown): GameStatsIdentity {
  if (
    !isRecord(value) ||
    !isWeek(value.week) ||
    !isTeamId(value.teamId) ||
    !isTeamId(value.opponentTeamId) ||
    value.teamId === value.opponentTeamId
  )
    throw new TypeError('Invalid Game Stats identity');
  return { ...parseGameIdentity(value), week: value.week, teamId: value.teamId, opponentTeamId: value.opponentTeamId };
}
export function parsePlayerGameStats(value: unknown): PlayerGameStats {
  const identity = parseGameStatsIdentity(value);
  if (
    !isRecord(value) ||
    !isPlayerId(value.playerId) ||
    (value.gamesPlayed !== 0 && value.gamesPlayed !== 1) ||
    value.snaps !== null
  )
    throw new TypeError('Invalid Player Game Stats');
  return {
    ...identity,
    ...parsePlayerMetrics(value),
    playerId: value.playerId,
    gamesPlayed: value.gamesPlayed,
    snaps: value.snaps,
  };
}
export function parseTeamGameStats(value: unknown): TeamGameStats {
  const identity = parseGameStatsIdentity(value);
  if (
    !isRecord(value) ||
    !isInteger(value.points, 0) ||
    !isInteger(value.pointsQ1, 0) ||
    !isInteger(value.pointsQ2, 0) ||
    !isInteger(value.pointsQ3, 0) ||
    !isInteger(value.pointsQ4, 0) ||
    !isInteger(value.pointsOt, 0)
  )
    throw new TypeError('Invalid Team Game Stats');
  return {
    ...identity,
    ...parseTeamMetrics(value),
    points: value.points,
    pointsQ1: value.pointsQ1,
    pointsQ2: value.pointsQ2,
    pointsQ3: value.pointsQ3,
    pointsQ4: value.pointsQ4,
    pointsOt: value.pointsOt,
  };
}
