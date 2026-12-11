import type {
  BaseRatings,
  Event,
  Game,
  GameState,
  Play,
  Player,
  PlayerAge,
  PlayerGameStats,
  PlayerId,
  PlayerInjury,
  PlayerPosition,
  PlayerSnapCount,
  ScheduledGame,
  SeasonId,
  Team,
  TeamGameStats,
  TeamId,
  Week,
} from './football-entities.ts';
import {
  parseEvent,
  parseGame,
  parseGameState,
  parsePlay,
  parsePlayer,
  parsePlayerGameStats,
  parsePlayerInjury,
  parsePlayerSnapCount,
  parseScheduledGame,
  parseTeam,
  parseTeamGameStats,
  ratingKeys,
} from './football-entities.ts';
import {
  type PlayerMetricRow,
  playerMetricsFromRow,
  playerMetricsToRow,
  type TeamMetricRow,
  teamMetricsFromRow,
  teamMetricsToRow,
} from './game-stat-metrics.ts';

type SnakeCase<S extends string> = S extends `${infer Head}${infer Tail}`
  ? `${Head extends Lowercase<Head> ? Head : `_${Lowercase<Head>}`}${SnakeCase<Tail>}`
  : S;
/** An entity's stored row: the same fields under the snake_case names the schema gives its columns. */
type SnakeCaseKeys<T> = { [K in keyof T as SnakeCase<K & string>]: T[K] };

type TeamRow = SnakeCaseKeys<Team>;
type GameIdentityRow = SnakeCaseKeys<Pick<Game, 'gameId' | 'leagueId' | 'seasonId'>>;
type ScheduledGameRow = SnakeCaseKeys<ScheduledGame>;
export type GameRow = SnakeCaseKeys<Game>;
export type PlayRow = SnakeCaseKeys<Play>;
export type GameStateRow = SnakeCaseKeys<GameState>;
export type EventRow = SnakeCaseKeys<Event>;
export type PlayerInjuryRow = SnakeCaseKeys<PlayerInjury>;
export type PlayerSnapCountRow = SnakeCaseKeys<PlayerSnapCount>;
type PlayerRow = BaseRatings & {
  player_id: PlayerId;
  season_id: SeasonId;
  player_name: string;
  team_id: TeamId;
  age: PlayerAge;
  position: PlayerPosition['position'];
  detailed_position: PlayerPosition['detailedPosition'];
  player_unit: PlayerPosition['playerUnit'];
};

function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function row(value: unknown): Record<string, unknown> {
  if (!isRow(value)) throw new TypeError('Invalid row');
  return value;
}

function renameKeys(data: object, rename: (key: string) => string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).map(([key, field]) => [rename(key), field]));
}
function camelCased(data: Record<string, unknown>): Record<string, unknown> {
  return renameKeys(data, key => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()));
}
function snakeCased<T extends object>(entity: T): SnakeCaseKeys<T> {
  return renameKeys(entity, key => key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)) as SnakeCaseKeys<T>;
}

export function parseTeamRow(value: unknown): Team {
  return parseTeam(camelCased(row(value)));
}
export function parseGameRow(value: unknown): Game {
  return parseGame(camelCased(row(value)));
}
export function parseScheduledGameRow(value: unknown): ScheduledGame {
  return parseScheduledGame(camelCased(row(value)));
}
export function parsePlayerRow(value: unknown): Player {
  const data = row(value);
  return parsePlayer({
    playerId: data.player_id,
    seasonId: data.season_id,
    playerName: data.player_name,
    teamId: data.team_id,
    age: data.age,
    position: data.position,
    detailedPosition: data.detailed_position,
    playerUnit: data.player_unit,
    baseRatings: Object.fromEntries(ratingKeys.map(key => [key, data[key]])),
  });
}
export function teamToRow(team: Team): TeamRow {
  return snakeCased(team);
}
export function gameToRow(game: Game): GameRow {
  return snakeCased(game);
}
/** Takes only the Scheduled Game fields, so a Game passes without its own identity. */
export function scheduledGameToRow({
  scheduledGameId,
  seasonId,
  week,
  homeTeamId,
  awayTeamId,
}: ScheduledGame): ScheduledGameRow {
  return snakeCased({ scheduledGameId, seasonId, week, homeTeamId, awayTeamId });
}
export function playerToRow(player: Player): PlayerRow {
  return {
    player_id: player.playerId,
    season_id: player.seasonId,
    player_name: player.playerName,
    team_id: player.teamId,
    age: player.age,
    position: player.position,
    detailed_position: player.detailedPosition,
    player_unit: player.playerUnit,
    hgt: player.baseRatings.hgt,
    stre: player.baseRatings.stre,
    spd: player.baseRatings.spd,
    endu: player.baseRatings.endu,
    thv: player.baseRatings.thv,
    thp: player.baseRatings.thp,
    tha: player.baseRatings.tha,
    bsc: player.baseRatings.bsc,
    elu: player.baseRatings.elu,
    rtr: player.baseRatings.rtr,
    hnd: player.baseRatings.hnd,
    rbk: player.baseRatings.rbk,
    pbk: player.baseRatings.pbk,
    pcv: player.baseRatings.pcv,
    tck: player.baseRatings.tck,
    prs: player.baseRatings.prs,
    rns: player.baseRatings.rns,
    kpw: player.baseRatings.kpw,
    kac: player.baseRatings.kac,
    ppw: player.baseRatings.ppw,
    pac: player.baseRatings.pac,
  };
}

export function parsePlayRow(value: unknown): Play {
  return parsePlay(camelCased(row(value)));
}
export function playToRow(play: Play): PlayRow {
  return snakeCased(play);
}
export function parseGameStateRow(value: unknown): GameState {
  return parseGameState(camelCased(row(value)));
}
export function gameStateToRow(state: GameState): GameStateRow {
  return snakeCased(state);
}
export function parseEventRow(value: unknown): Event {
  return parseEvent(camelCased(row(value)));
}
export function eventToRow(event: Event): EventRow {
  return snakeCased(event);
}
export function parsePlayerInjuryRow(value: unknown): PlayerInjury {
  return parsePlayerInjury(camelCased(row(value)));
}
export function playerInjuryToRow(injury: PlayerInjury): PlayerInjuryRow {
  return snakeCased(injury);
}
export function parsePlayerSnapCountRow(value: unknown): PlayerSnapCount {
  return parsePlayerSnapCount(camelCased(row(value)));
}
export function playerSnapCountToRow(count: PlayerSnapCount): PlayerSnapCountRow {
  return snakeCased(count);
}

interface GameStatsIdentityRow extends GameIdentityRow {
  week: Week;
  team_id: TeamId;
  opponent_team_id: TeamId;
}
interface PlayerGameStatsRow extends GameStatsIdentityRow, PlayerMetricRow {
  player_id: PlayerId;
  games_played: PlayerGameStats['gamesPlayed'];
  snaps: PlayerGameStats['snaps'];
}
interface TeamGameStatsRow extends GameStatsIdentityRow, TeamMetricRow {
  points: number;
  points_q1: number;
  points_q2: number;
  points_q3: number;
  points_q4: number;
  points_ot: number;
}
export function playerGameStatsToRow(stats: PlayerGameStats): PlayerGameStatsRow {
  return {
    game_id: stats.gameId,
    league_id: stats.leagueId,
    season_id: stats.seasonId,
    week: stats.week,
    team_id: stats.teamId,
    opponent_team_id: stats.opponentTeamId,
    player_id: stats.playerId,
    ...playerMetricsToRow(stats),
    games_played: stats.gamesPlayed,
    snaps: stats.snaps,
  };
}
export function teamGameStatsToRow(stats: TeamGameStats): TeamGameStatsRow {
  return {
    game_id: stats.gameId,
    league_id: stats.leagueId,
    season_id: stats.seasonId,
    week: stats.week,
    team_id: stats.teamId,
    opponent_team_id: stats.opponentTeamId,
    ...teamMetricsToRow(stats),
    points: stats.points,
    points_q1: stats.pointsQ1,
    points_q2: stats.pointsQ2,
    points_q3: stats.pointsQ3,
    points_q4: stats.pointsQ4,
    points_ot: stats.pointsOt,
  };
}
export function parsePlayerGameStatsRow(value: unknown): PlayerGameStats {
  const data = row(value);
  return parsePlayerGameStats({
    gameId: data.game_id,
    leagueId: data.league_id,
    seasonId: data.season_id,
    week: data.week,
    teamId: data.team_id,
    opponentTeamId: data.opponent_team_id,
    playerId: data.player_id,
    ...playerMetricsFromRow(data),
    gamesPlayed: data.games_played,
    snaps: data.snaps,
  });
}
export function parseTeamGameStatsRow(value: unknown): TeamGameStats {
  const data = row(value);
  return parseTeamGameStats({
    gameId: data.game_id,
    leagueId: data.league_id,
    seasonId: data.season_id,
    week: data.week,
    teamId: data.team_id,
    opponentTeamId: data.opponent_team_id,
    ...teamMetricsFromRow(data),
    points: data.points,
    pointsQ1: data.points_q1,
    pointsQ2: data.points_q2,
    pointsQ3: data.points_q3,
    pointsQ4: data.points_q4,
    pointsOt: data.points_ot,
  });
}
