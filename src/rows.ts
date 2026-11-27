import type {
  BaseRatings,
  Game,
  GameId,
  Play,
  Player,
  PlayerAge,
  PlayerId,
  PlayerPosition,
  SeasonId,
  Team,
  TeamCode,
  TeamId,
  Week,
} from './model.ts';
import { parseGame, parsePlay, parsePlayer, parseTeam, ratingKeys } from './model.ts';

export interface TeamRow {
  team_id: TeamId;
  team_code: TeamCode;
  team_name: string;
  region: string;
}
export interface GameRow {
  game_id: GameId;
  season_id: SeasonId;
  week: Week;
  home_team_id: TeamId;
  away_team_id: TeamId;
}
export type PlayerRow = BaseRatings & {
  player_id: PlayerId;
  player_name: string;
  team_id: TeamId;
  age: PlayerAge;
  position: PlayerPosition['position'];
  detailed_position: PlayerPosition['detailedPosition'];
  player_unit: PlayerPosition['playerUnit'];
  injury_status: Player['injuryStatus'];
};

function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function row(value: unknown): Record<string, unknown> {
  if (!isRow(value)) throw new TypeError('Invalid row');
  return value;
}

export function parseTeamRow(value: unknown): Team {
  const data = row(value);
  return parseTeam({ teamId: data.team_id, teamCode: data.team_code, teamName: data.team_name, region: data.region });
}
export function parseGameRow(value: unknown): Game {
  const data = row(value);
  return parseGame({
    gameId: data.game_id,
    seasonId: data.season_id,
    week: data.week,
    homeTeamId: data.home_team_id,
    awayTeamId: data.away_team_id,
  });
}
export function parsePlayerRow(value: unknown): Player {
  const data = row(value);
  return parsePlayer({
    playerId: data.player_id,
    playerName: data.player_name,
    teamId: data.team_id,
    age: data.age,
    position: data.position,
    detailedPosition: data.detailed_position,
    playerUnit: data.player_unit,
    injuryStatus: data.injury_status,
    baseRatings: Object.fromEntries(ratingKeys.map(key => [key, data[key]])),
  });
}
export function teamToRow(team: Team): TeamRow {
  return { team_id: team.teamId, team_code: team.teamCode, team_name: team.teamName, region: team.region };
}
export function gameToRow(game: Game): GameRow {
  return {
    game_id: game.gameId,
    season_id: game.seasonId,
    week: game.week,
    home_team_id: game.homeTeamId,
    away_team_id: game.awayTeamId,
  };
}
export function playerToRow(player: Player): PlayerRow {
  return {
    player_id: player.playerId,
    player_name: player.playerName,
    team_id: player.teamId,
    age: player.age,
    position: player.position,
    detailed_position: player.detailedPosition,
    player_unit: player.playerUnit,
    injury_status: player.injuryStatus,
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

export interface PlayRow {
  game_id: GameId;
  play_id: Play['playId'];
  drive_number: number;
  play_order: number;
  play_type: Play['playType'];
  play_duration_seconds: number;
  clock_run_stop_after_play: Play['clockRunStopAfterPlay'];
}
export function parsePlayRow(value: unknown): Play {
  const data = row(value);
  return parsePlay({
    gameId: data.game_id,
    playId: data.play_id,
    driveNumber: data.drive_number,
    playOrder: data.play_order,
    playType: data.play_type,
    playDurationSeconds: data.play_duration_seconds,
    clockRunStopAfterPlay: data.clock_run_stop_after_play,
  });
}
export function playToRow(play: Play): PlayRow {
  return {
    game_id: play.gameId,
    play_id: play.playId,
    drive_number: play.driveNumber,
    play_order: play.playOrder,
    play_type: play.playType,
    play_duration_seconds: play.playDurationSeconds,
    clock_run_stop_after_play: play.clockRunStopAfterPlay,
  };
}
