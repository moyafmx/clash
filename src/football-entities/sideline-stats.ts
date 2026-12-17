import { type FirstDownCredits, parseFirstDownCredits } from '../game-stat-metrics.ts';
import type { PlayerId, TeamId } from './core.ts';
import { type GameIdentity, isInteger, isPlayerId, isRecord, isTeamId, parseGameIdentity } from './shared.ts';

/**
 * A Player's Sideline Stats in one Game: his Snap Count, the actions played out, kickoffs and onside kicks included,
 * on which he was among the Players on Field, and his Player First Downs and Fourth Down Conversions. Only Players
 * with at least one snap have them.
 */
export type PlayerSidelineStats = GameIdentity &
  FirstDownCredits & {
    playerId: PlayerId;
    teamId: TeamId;
    snaps: number;
  };

/** The Events that start an action counted in Snap Counts, as its first Play's first Event. */
export const SNAP_START_EVENTS: ReadonlySet<string> = new Set(['snap', 'kickoff', 'onsideKick']);

export function parsePlayerSidelineStats(value: unknown): PlayerSidelineStats {
  if (!isRecord(value)) throw new TypeError('Invalid Sideline Stats');
  const { playerId, teamId, snaps } = value;
  if (!isPlayerId(playerId) || !isTeamId(teamId) || !isInteger(snaps, 1)) throw new TypeError('Invalid Sideline Stats');
  return { ...parseGameIdentity(value), playerId, teamId, snaps, ...parseFirstDownCredits(value) };
}
