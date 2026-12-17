// Football entities: branded IDs, record types and single-record parsers. Internals live in ./football-entities/:
// core (Team, Game, Player), play, game-state, event, game-stat-records (Player and Team Game Stats) and shared
// (identity guards and integer checks), injury (Player Injuries) and sideline-stats (Sideline Stats). Cross-record batch checks live in ./record-checks.ts.
export {
  type BaseRating,
  type BaseRatings,
  checkOneGamePerTeamPerWeek,
  type Game,
  type GameId,
  type LeagueId,
  type Player,
  type PlayerAge,
  type PlayerFields,
  type PlayerId,
  type PlayerPosition,
  parseGame,
  parsePlayer,
  parseScheduledGame,
  parseTeam,
  ratingKeys,
  type ScheduledGame,
  type ScheduledGameId,
  type SeasonId,
  type Team,
  type TeamCode,
  type TeamId,
  type Week,
} from './football-entities/core.ts';
export {
  type ActionEventName,
  type Event,
  type EventId,
  type EventName,
  parseEvent,
  withoutInjuries,
} from './football-entities/event.ts';
export {
  type GameStatsIdentity,
  type PlayerGameStats,
  parsePlayerGameStats,
  parseTeamGameStats,
  type TeamGameStats,
} from './football-entities/game-stat-records.ts';
export { FINAL_STATE_PLAY_ID, type GameState, parseGameState } from './football-entities/game-state.ts';
export { isOut, type PlayerInjury, parsePlayerInjury } from './football-entities/injury.ts';
export {
  type ActionDetails,
  type DriveGrouping,
  type Play,
  type PlayerInvolvement,
  type PlayId,
  type PlayType,
  parsePlay,
} from './football-entities/play.ts';
export { isInteger, isLeagueId, sameGame } from './football-entities/shared.ts';
export {
  type PlayerSidelineStats,
  parsePlayerSidelineStats,
  SNAP_START_EVENTS,
} from './football-entities/sideline-stats.ts';
