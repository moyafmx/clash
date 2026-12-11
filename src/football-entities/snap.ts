import type { PlayerId, TeamId } from './core.ts';
import { type GameIdentity, isInteger, isPlayerId, isRecord, isTeamId, parseGameIdentity } from './shared.ts';

/**
 * A Player's Snap Count in one Game: the actions played out, kickoffs and onside kicks included, on which he was among
 * the Players on Field. Only Players with at least one snap have one.
 */
export type PlayerSnapCount = GameIdentity & {
  playerId: PlayerId;
  teamId: TeamId;
  snaps: number;
};

/** The Events that start an action counted in Snap Counts, as its first Play's first Event. */
export const SNAP_START_EVENTS: ReadonlySet<string> = new Set(['snap', 'kickoff', 'onsideKick']);

export function parsePlayerSnapCount(value: unknown): PlayerSnapCount {
  if (!isRecord(value)) throw new TypeError('Invalid Snap Count');
  const { playerId, teamId, snaps } = value;
  if (!isPlayerId(playerId) || !isTeamId(teamId) || !isInteger(snaps, 1)) throw new TypeError('Invalid Snap Count');
  return { ...parseGameIdentity(value), playerId, teamId, snaps };
}
