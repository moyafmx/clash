import type {
  BaseRatings,
  Event,
  Game,
  GameId,
  GameState,
  LeagueId,
  Play,
  Player,
  PlayerAge,
  PlayerGameStats,
  PlayerId,
  PlayerPosition,
  ScheduledGame,
  SeasonId,
  Team,
  TeamCode,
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

export interface TeamRow {
  team_id: TeamId;
  team_code: TeamCode;
  team_name: string;
  region: string;
}
export interface GameIdentityRow {
  game_id: GameId;
  league_id: LeagueId;
  season_id: SeasonId;
}
export interface ScheduledGameRow {
  scheduled_game_id: ScheduledGame['scheduledGameId'];
  season_id: SeasonId;
  week: Week;
  home_team_id: TeamId;
  away_team_id: TeamId;
}
export type GameRow = GameIdentityRow & ScheduledGameRow;
export type PlayerRow = BaseRatings & {
  player_id: PlayerId;
  season_id: SeasonId;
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
    leagueId: data.league_id,
    scheduledGameId: data.scheduled_game_id,
    seasonId: data.season_id,
    week: data.week,
    homeTeamId: data.home_team_id,
    awayTeamId: data.away_team_id,
  });
}
export function parseScheduledGameRow(value: unknown): ScheduledGame {
  const data = row(value);
  return parseScheduledGame({
    scheduledGameId: data.scheduled_game_id,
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
    seasonId: data.season_id,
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
  return { game_id: game.gameId, league_id: game.leagueId, ...scheduledGameToRow(game) };
}
export function scheduledGameToRow(game: ScheduledGame): ScheduledGameRow {
  return {
    scheduled_game_id: game.scheduledGameId,
    season_id: game.seasonId,
    week: game.week,
    home_team_id: game.homeTeamId,
    away_team_id: game.awayTeamId,
  };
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

export interface PlayRow extends GameIdentityRow {
  possession_team_id: Play['possessionTeamId'];
  main_player_id: Play['mainPlayerId'];
  related_player_id: Play['relatedPlayerId'];
  related_player_team_id: Play['relatedPlayerTeamId'];
  yard_gain: Play['yardGain'];
  play_id: Play['playId'];
  drive_number: number | null;
  play_order: number | null;
  play_type: Play['playType'];
  play_duration_seconds: number;
  clock_run_stop_after_play: Play['clockRunStopAfterPlay'];
}
export function parsePlayRow(value: unknown): Play {
  const data = row(value);
  return parsePlay({
    possessionTeamId: data.possession_team_id,
    mainPlayerId: data.main_player_id,
    relatedPlayerId: data.related_player_id,
    relatedPlayerTeamId: data.related_player_team_id,
    yardGain: data.yard_gain,
    gameId: data.game_id,
    leagueId: data.league_id,
    seasonId: data.season_id,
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
    possession_team_id: play.possessionTeamId,
    main_player_id: play.mainPlayerId,
    related_player_id: play.relatedPlayerId,
    related_player_team_id: play.relatedPlayerTeamId,
    yard_gain: play.yardGain,
    game_id: play.gameId,
    league_id: play.leagueId,
    season_id: play.seasonId,
    play_id: play.playId,
    drive_number: play.driveNumber,
    play_order: play.playOrder,
    play_type: play.playType,
    play_duration_seconds: play.playDurationSeconds,
    clock_run_stop_after_play: play.clockRunStopAfterPlay,
  };
}

export interface GameStateRow extends GameIdentityRow {
  play_id: GameState['playId'];
  game_state_sequence: GameState['gameStateSequence'];
  home_team_id: GameState['homeTeamId'];
  away_team_id: GameState['awayTeamId'];
  possession_team_id: GameState['possessionTeamId'];
  home_score: GameState['homeScore'];
  away_score: GameState['awayScore'];
  home_timeouts: GameState['homeTimeouts'];
  away_timeouts: GameState['awayTimeouts'];
  down: GameState['down'];
  yards_to_down: GameState['yardsToDown'];
  yards_to_goal: GameState['yardsToGoal'];
  period: GameState['period'];
  clock_seconds_remaining: GameState['clockSecondsRemaining'];
  clock_run_stop_status: GameState['clockRunStopStatus'];
}
export function parseGameStateRow(value: unknown): GameState {
  const data = row(value);
  return parseGameState({
    gameId: data.game_id,
    leagueId: data.league_id,
    seasonId: data.season_id,
    playId: data.play_id,
    gameStateSequence: data.game_state_sequence,
    homeTeamId: data.home_team_id,
    awayTeamId: data.away_team_id,
    possessionTeamId: data.possession_team_id,
    homeScore: data.home_score,
    awayScore: data.away_score,
    homeTimeouts: data.home_timeouts,
    awayTimeouts: data.away_timeouts,
    down: data.down,
    yardsToDown: data.yards_to_down,
    yardsToGoal: data.yards_to_goal,
    period: data.period,
    clockSecondsRemaining: data.clock_seconds_remaining,
    clockRunStopStatus: data.clock_run_stop_status,
  });
}
export function gameStateToRow(state: GameState): GameStateRow {
  return {
    game_id: state.gameId,
    league_id: state.leagueId,
    season_id: state.seasonId,
    play_id: state.playId,
    game_state_sequence: state.gameStateSequence,
    home_team_id: state.homeTeamId,
    away_team_id: state.awayTeamId,
    possession_team_id: state.possessionTeamId,
    home_score: state.homeScore,
    away_score: state.awayScore,
    home_timeouts: state.homeTimeouts,
    away_timeouts: state.awayTimeouts,
    down: state.down,
    yards_to_down: state.yardsToDown,
    yards_to_goal: state.yardsToGoal,
    period: state.period,
    clock_seconds_remaining: state.clockSecondsRemaining,
    clock_run_stop_status: state.clockRunStopStatus,
  };
}

export interface EventRow extends GameIdentityRow {
  possession_team_id: Event['possessionTeamId'];
  main_player_id: Event['mainPlayerId'];
  related_player_id: Event['relatedPlayerId'];
  related_player_team_id: Event['relatedPlayerTeamId'];
  event_yards: Event['eventYards'];
  event_details: Event['eventDetails'];
  is_recorded: Event['isRecorded'];
  play_id: Event['playId'];
  event_id: Event['eventId'];
  event_order: Event['eventOrder'];
  event_name: Event['eventName'];
  is_play_start: boolean;
  is_play_end: boolean;
}
export function parseEventRow(value: unknown): Event {
  const data = row(value);
  return parseEvent({
    possessionTeamId: data.possession_team_id,
    mainPlayerId: data.main_player_id,
    relatedPlayerId: data.related_player_id,
    relatedPlayerTeamId: data.related_player_team_id,
    eventYards: data.event_yards,
    eventDetails: data.event_details,
    isRecorded: data.is_recorded,
    gameId: data.game_id,
    leagueId: data.league_id,
    seasonId: data.season_id,
    playId: data.play_id,
    eventId: data.event_id,
    eventOrder: data.event_order,
    eventName: data.event_name,
    isPlayStart: data.is_play_start,
    isPlayEnd: data.is_play_end,
  });
}
export function eventToRow(event: Event): EventRow {
  return {
    possession_team_id: event.possessionTeamId,
    main_player_id: event.mainPlayerId,
    related_player_id: event.relatedPlayerId,
    related_player_team_id: event.relatedPlayerTeamId,
    event_yards: event.eventYards,
    event_details: event.eventDetails,
    is_recorded: event.isRecorded,
    game_id: event.gameId,
    league_id: event.leagueId,
    season_id: event.seasonId,
    play_id: event.playId,
    event_id: event.eventId,
    event_order: event.eventOrder,
    event_name: event.eventName,
    is_play_start: event.isPlayStart,
    is_play_end: event.isPlayEnd,
  };
}

export interface GameStatsIdentityRow extends GameIdentityRow {
  week: Week;
  team_id: TeamId;
  opponent_team_id: TeamId;
}
export interface PlayerGameStatsRow extends GameStatsIdentityRow, PlayerMetricRow {
  player_id: PlayerId;
  games_played: PlayerGameStats['gamesPlayed'];
  snaps: PlayerGameStats['snaps'];
}
export interface TeamGameStatsRow extends GameStatsIdentityRow, TeamMetricRow {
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
