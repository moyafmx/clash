import { parsePlayer, parseSimGame, parseSimTeam, ratingKeys } from './model.ts';
import type { BaseRatings, Player, PlayerAge, PlayerId, PlayerPosition, SimGame, SimGameId, SimTeam, TeamId, TeamShortName } from './model.ts';

export interface TeamRow { team_id: TeamId; short_name: TeamShortName; team_name: string; region: string }
export interface GameRow { sim_game_id: SimGameId; home_team_id: TeamId; away_team_id: TeamId }
export type PlayerRow = BaseRatings & {
  player_id: PlayerId; player_name: string; team_id: TeamId; age: PlayerAge;
  position: PlayerPosition['position']; detailed_position: PlayerPosition['detailedPosition'];
  player_unit: PlayerPosition['playerUnit']; injury_status: Player['injuryStatus'];
};

function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function row(value: unknown): Record<string, unknown> {
  if (!isRow(value)) throw new TypeError('Invalid row');
  return value;
}

export function parseTeamRow(value: unknown): SimTeam {
  const data = row(value);
  return parseSimTeam({ teamId: data.team_id, shortName: data.short_name, teamName: data.team_name, region: data.region });
}
export function parseGameRow(value: unknown): SimGame {
  const data = row(value);
  return parseSimGame({ simGameId: data.sim_game_id, homeTeamId: data.home_team_id, awayTeamId: data.away_team_id });
}
export function parsePlayerRow(value: unknown): Player {
  const data = row(value);
  return parsePlayer({
    playerId: data.player_id, playerName: data.player_name, teamId: data.team_id, age: data.age,
    position: data.position, detailedPosition: data.detailed_position, playerUnit: data.player_unit,
    injuryStatus: data.injury_status, baseRatings: Object.fromEntries(ratingKeys.map(key => [key, data[key]])),
  });
}
export function teamToRow(team: SimTeam): TeamRow {
  return { team_id: team.teamId, short_name: team.shortName, team_name: team.teamName, region: team.region };
}
export function gameToRow(game: SimGame): GameRow {
  return { sim_game_id: game.simGameId, home_team_id: game.homeTeamId, away_team_id: game.awayTeamId };
}
export function playerToRow(player: Player): PlayerRow {
  return {
    player_id: player.playerId, player_name: player.playerName, team_id: player.teamId, age: player.age,
    position: player.position, detailed_position: player.detailedPosition, player_unit: player.playerUnit,
    injury_status: player.injuryStatus,
    hgt: player.baseRatings.hgt, stre: player.baseRatings.stre, spd: player.baseRatings.spd,
    endu: player.baseRatings.endu, thv: player.baseRatings.thv, thp: player.baseRatings.thp,
    tha: player.baseRatings.tha, bsc: player.baseRatings.bsc, elu: player.baseRatings.elu,
    rtr: player.baseRatings.rtr, hnd: player.baseRatings.hnd, rbk: player.baseRatings.rbk,
    pbk: player.baseRatings.pbk, pcv: player.baseRatings.pcv, tck: player.baseRatings.tck,
    prs: player.baseRatings.prs, rns: player.baseRatings.rns, kpw: player.baseRatings.kpw,
    kac: player.baseRatings.kac, ppw: player.baseRatings.ppw, pac: player.baseRatings.pac,
  };
}
