export type TeamId = string & { readonly __brand: 'TeamId' };
export type TeamCode = string & { readonly __brand: 'TeamCode' };
export type GameId = string & { readonly __brand: 'GameId' };
export type SeasonId = string & { readonly __brand: 'SeasonId' };
export type Week = number & { readonly __brand: 'Week' };
export type PlayerId = string & { readonly __brand: 'PlayerId' };
export type BaseRating = number & { readonly __brand: 'BaseRating' };
export type PlayerAge = number & { readonly __brand: 'PlayerAge' };

export interface Team {
  teamId: TeamId;
  teamCode: TeamCode;
  teamName: string;
  region: string;
}
export interface Game {
  gameId: GameId;
  seasonId: SeasonId;
  week: Week;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
}
export type PlayerPosition =
  | { position: 'QB'; detailedPosition: 'QB'; playerUnit: 'offense' }
  | { position: 'RB'; detailedPosition: 'RB'; playerUnit: 'offense' }
  | { position: 'WR'; detailedPosition: 'WR'; playerUnit: 'offense' }
  | { position: 'TE'; detailedPosition: 'TE'; playerUnit: 'offense' }
  | { position: 'OL'; detailedPosition: 'LT' | 'LG' | 'C' | 'RG' | 'RT'; playerUnit: 'offense' }
  | { position: 'OL'; detailedPosition: 'LS'; playerUnit: 'kicking' }
  | { position: 'DL'; detailedPosition: 'DE' | 'DT' | 'NT'; playerUnit: 'defense' }
  | { position: 'DP'; detailedPosition: 'LB' | 'CB' | 'FS' | 'SS'; playerUnit: 'defense' }
  | { position: 'K'; detailedPosition: 'K' | 'P'; playerUnit: 'kicking' };

export interface BaseRatings {
  hgt: BaseRating;
  stre: BaseRating;
  spd: BaseRating;
  endu: BaseRating;
  thv: BaseRating;
  thp: BaseRating;
  tha: BaseRating;
  bsc: BaseRating;
  elu: BaseRating;
  rtr: BaseRating;
  hnd: BaseRating;
  rbk: BaseRating;
  pbk: BaseRating;
  pcv: BaseRating;
  tck: BaseRating;
  prs: BaseRating;
  rns: BaseRating;
  kpw: BaseRating;
  kac: BaseRating;
  ppw: BaseRating;
  pac: BaseRating;
}
export interface PlayerFields {
  playerId: PlayerId;
  playerName: string;
  teamId: TeamId;
  age: PlayerAge;
  injuryStatus: 'healthy' | 'injured';
  baseRatings: BaseRatings;
}
export type Player = PlayerFields & PlayerPosition;

export const ratingKeys: readonly (keyof BaseRatings)[] = Object.freeze([
  'hgt',
  'stre',
  'spd',
  'endu',
  'thv',
  'thp',
  'tha',
  'bsc',
  'elu',
  'rtr',
  'hnd',
  'rbk',
  'pbk',
  'pcv',
  'tck',
  'prs',
  'rns',
  'kpw',
  'kac',
  'ppw',
  'pac',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isTeamId(value: unknown): value is TeamId {
  return typeof value === 'string' && value.length >= 2 && value.length <= 3 && /^[A-Z]{2,3}$/.test(value);
}
function isTeamCode(value: unknown): value is TeamCode {
  return typeof value === 'string' && value.length === 4 && /^tm(0[1-9]|[12][0-9]|3[0-2])$/.test(value);
}
function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && value.length === 6 && /^gm[0-9]{4}$/.test(value) && value !== 'gm0000';
}
function isSeasonId(value: unknown): value is SeasonId {
  return typeof value === 'string' && value.length <= 20 && /^[A-Z0-9][A-Z0-9-]*$/.test(value);
}
function isWeek(value: unknown): value is Week {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 18;
}
function isPlayerId(value: unknown): value is PlayerId {
  return typeof value === 'string' && value.length === 6 && /^pl[1-9][0-9]{3}$/.test(value);
}
function isAge(value: unknown): value is PlayerAge {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}
function isRating(value: unknown): value is BaseRating {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}
function isRatings(value: unknown): value is BaseRatings {
  return isRecord(value) && ratingKeys.every(key => isRating(value[key]));
}
function isPosition(value: Record<string, unknown>): value is Record<string, unknown> & PlayerPosition {
  const { position, detailedPosition: detail, playerUnit: unit } = value;
  return (
    (unit === 'offense' && position === detail && ['QB', 'RB', 'WR', 'TE'].some(item => item === position)) ||
    (unit === 'offense' && position === 'OL' && ['LT', 'LG', 'C', 'RG', 'RT'].some(item => item === detail)) ||
    (unit === 'kicking' && position === 'OL' && detail === 'LS') ||
    (unit === 'defense' && position === 'DL' && ['DE', 'DT', 'NT'].some(item => item === detail)) ||
    (unit === 'defense' && position === 'DP' && ['LB', 'CB', 'FS', 'SS'].some(item => item === detail)) ||
    (unit === 'kicking' && position === 'K' && (detail === 'K' || detail === 'P'))
  );
}

export function parseTeam(value: unknown): Team {
  if (
    !isRecord(value) ||
    !isTeamId(value.teamId) ||
    !isTeamCode(value.teamCode) ||
    typeof value.teamName !== 'string' ||
    typeof value.region !== 'string'
  )
    throw new TypeError('Invalid Team');
  const teamName = value.teamName.trim();
  const region = value.region.trim();
  if (!teamName || !region) throw new TypeError('Invalid Team');
  return { teamId: value.teamId, teamCode: value.teamCode, teamName, region };
}
export function parseGame(value: unknown): Game {
  if (
    !isRecord(value) ||
    !isGameId(value.gameId) ||
    !isSeasonId(value.seasonId) ||
    !isWeek(value.week) ||
    !isTeamId(value.homeTeamId) ||
    !isTeamId(value.awayTeamId) ||
    value.homeTeamId === value.awayTeamId
  )
    throw new TypeError('Invalid Game');
  return {
    gameId: value.gameId,
    seasonId: value.seasonId,
    week: value.week,
    homeTeamId: value.homeTeamId,
    awayTeamId: value.awayTeamId,
  };
}
/** Rejects a schedule in which a Team plays more than one Game in the same Week of a Season. */
export function checkOneGamePerTeamPerWeek(games: readonly Game[]): void {
  const seen = new Map<string, GameId>();
  for (const game of games)
    for (const teamId of [game.homeTeamId, game.awayTeamId]) {
      const key = JSON.stringify([game.seasonId, game.week, teamId]);
      const other = seen.get(key);
      if (other)
        throw new RangeError(
          `Team ${teamId} plays both ${other} and ${game.gameId} in Season ${game.seasonId}, Week ${game.week}`,
        );
      seen.set(key, game.gameId);
    }
}
export function parsePlayer(value: unknown): Player {
  if (
    !isRecord(value) ||
    !isPlayerId(value.playerId) ||
    typeof value.playerName !== 'string' ||
    !/\S/u.test(value.playerName) ||
    [...value.playerName].length > 60 ||
    !isTeamId(value.teamId) ||
    !isAge(value.age) ||
    (value.injuryStatus !== 'healthy' && value.injuryStatus !== 'injured') ||
    !isRatings(value.baseRatings) ||
    !isPosition(value)
  )
    throw new TypeError('Invalid Player');
  const position: Record<string, unknown> = {
    position: value.position,
    detailedPosition: value.detailedPosition,
    playerUnit: value.playerUnit,
  };
  if (!isPosition(position)) throw new TypeError('Invalid Player position');
  const r = value.baseRatings;
  const baseRatings: BaseRatings = {
    hgt: r.hgt,
    stre: r.stre,
    spd: r.spd,
    endu: r.endu,
    thv: r.thv,
    thp: r.thp,
    tha: r.tha,
    bsc: r.bsc,
    elu: r.elu,
    rtr: r.rtr,
    hnd: r.hnd,
    rbk: r.rbk,
    pbk: r.pbk,
    pcv: r.pcv,
    tck: r.tck,
    prs: r.prs,
    rns: r.rns,
    kpw: r.kpw,
    kac: r.kac,
    ppw: r.ppw,
    pac: r.pac,
  };
  return {
    ...position,
    playerId: value.playerId,
    playerName: value.playerName,
    teamId: value.teamId,
    age: value.age,
    injuryStatus: value.injuryStatus,
    baseRatings,
  };
}
