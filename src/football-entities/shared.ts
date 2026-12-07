import type { Game, GameId, LeagueId, PlayerId, ScheduledGameId, SeasonId, TeamCode, TeamId, Week } from './core.ts';

export type GameIdentity = Pick<Game, 'gameId' | 'leagueId' | 'seasonId'>;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function isTeamId(value: unknown): value is TeamId {
  return typeof value === 'string' && value.length >= 2 && value.length <= 3 && /^[A-Z]{2,3}$/.test(value);
}
export function isTeamCode(value: unknown): value is TeamCode {
  return typeof value === 'string' && value.length === 4 && /^tm(0[1-9]|[12][0-9]|3[0-2])$/.test(value);
}
function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && value.length === 6 && /^gm[0-9]{4}$/.test(value) && value !== 'gm0000';
}
export function isSeasonId(value: unknown): value is SeasonId {
  return typeof value === 'string' && value.length <= 20 && /^[A-Z0-9][A-Z0-9-]*$/.test(value);
}
export function isLeagueId(value: unknown): value is LeagueId {
  return isSeasonId(value);
}
export function isScheduledGameId(value: unknown): value is ScheduledGameId {
  return isGameId(value);
}
export function parseGameIdentity(value: Record<string, unknown>): GameIdentity {
  if (!isGameId(value.gameId) || !isLeagueId(value.leagueId) || !isSeasonId(value.seasonId))
    throw new TypeError('Invalid Game identity');
  return { gameId: value.gameId, leagueId: value.leagueId, seasonId: value.seasonId };
}
export function sameGame(a: GameIdentity, b: GameIdentity): boolean {
  return a.gameId === b.gameId && a.leagueId === b.leagueId && a.seasonId === b.seasonId;
}
export function isWeek(value: unknown): value is Week {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 18;
}
export function isPlayerId(value: unknown): value is PlayerId {
  return typeof value === 'string' && value.length === 6 && /^pl[1-9][0-9]{3}$/.test(value);
}

export function isInteger(value: unknown, min: number, max = 2147483647): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
