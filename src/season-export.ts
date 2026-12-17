import type { LeagueId, Player, PlayerId, PlayerPosition, SeasonId } from './football-entities.ts';
import type { GameRecords, GameStatsResult } from './game-records.ts';
import type { SeasonData } from './game-simulation/pre-game.ts';
import { teamPointsToRow } from './game-stat-metrics.ts';
import { calculateRankMetrics, type RankMetricsRow } from './rank-metrics.ts';
import { playerGameStatsToRow, playerInjuryToRow, scheduledGameToRow, teamGameStatsToRow, teamToRow } from './rows.ts';

/** The Positions a Season Export keeps. Position K includes punters (Detailed Position P). */
export const EXPORT_POSITIONS: ReadonlySet<PlayerPosition['position']> = new Set(['QB', 'RB', 'WR', 'TE', 'K']);

type Row = Record<string, unknown>;

/** One simulated Game: as much of its records and stats as the export reads. */
export interface SimulatedGame {
  records: Pick<GameRecords, 'game' | 'injuries'>;
  stats: GameStatsResult;
}

export interface SeasonExportWeek {
  week: number;
  players: { player_game_stats: Row[]; player_injuries: Row[] };
  teams: { team_game_stats: Row[]; team_rank_metrics: Row[]; team_rank_metrics_allowed: Row[] };
  games: Row[];
}

export interface SeasonExport {
  league_id: LeagueId;
  season_id: SeasonId;
  seed: number;
  teams: Row[];
  games: Row[];
  players: Row[];
  weeks: SeasonExportWeek[];
}

/**
 * One League's Season Export, built from its Season data and every simulated Game, without the database. The Games
 * have already passed the TypeScript record checks: the simulation runs them when it calculates each Game's stats.
 */
export function buildSeasonExport(input: {
  leagueId: LeagueId;
  seed: number;
  data: SeasonData;
  games: readonly SimulatedGame[];
}): SeasonExport {
  const { leagueId, data, games } = input;
  const positions = new Map(data.players.map(player => [player.playerId, player.position]));
  const exported = (playerId: PlayerId) => {
    const position = positions.get(playerId);
    return position !== undefined && EXPORT_POSITIONS.has(position);
  };
  const injuries = games.flatMap(({ records }) => records.injuries).filter(injury => exported(injury.playerId));
  const rankMetrics = calculateRankMetrics({
    leagueId,
    seasonId: data.seasonId,
    teams: data.teams,
    scheduledGames: data.scheduledGames,
    teamGameStats: games.flatMap(({ stats }) => stats.teams),
  });
  const weeks = [...new Set(data.scheduledGames.map(game => game.week))].sort((a, b) => a - b);
  return {
    league_id: leagueId,
    season_id: data.seasonId,
    seed: input.seed,
    teams: data.teams.map(teamToRow),
    games: data.scheduledGames.map(game => {
      const { scheduled_game_id: game_id, ...row } = scheduledGameToRow(game);
      return { game_id, ...row };
    }),
    players: data.players.filter(player => exported(player.playerId)).map(playerRow),
    weeks: weeks.map(week => {
      const played = games.filter(({ records }) => records.game.week === week);
      const ofWeek = (rows: readonly RankMetricsRow[]) =>
        weekRows(
          rows.filter(row => row.week === week),
          'team_id',
        );
      return {
        week,
        players: {
          player_game_stats: weekRows(
            played
              .flatMap(({ stats }) => stats.players)
              .filter(stats => stats.snaps > 0 && exported(stats.playerId))
              .map(playerGameStatsToRow),
            'player_id',
          ),
          player_injuries: weekRows(
            injuries
              .filter(injury => injury.injuryWeekStart <= week && week <= injury.injuryWeekEnd)
              .map(playerInjuryToRow),
            'player_id',
          ),
        },
        teams: {
          team_game_stats: weekRows(played.flatMap(({ stats }) => stats.teams).map(teamGameStatsToRow), 'team_id'),
          team_rank_metrics: ofWeek(rankMetrics.fact_team_rank_metrics),
          team_rank_metrics_allowed: ofWeek(rankMetrics.fact_team_rank_metrics_allowed),
        },
        games: weekRows(played.map(gameScoreRow), 'game_id'),
      };
    }),
  };
}

/** The Player without his Season or Base Ratings. */
function playerRow(player: Player): Row {
  return {
    player_id: player.playerId,
    player_name: player.playerName,
    team_id: player.teamId,
    age: player.age,
    position: player.position,
    detailed_position: player.detailedPosition,
    player_unit: player.playerUnit,
  };
}

/** The Game's final score and score by quarter and overtime, from each Team's Team Game Stats. */
function gameScoreRow({ records: { game }, stats }: SimulatedGame): Row {
  const side = (prefix: 'home' | 'away', teamId: string): Row => {
    const team = stats.teams.find(row => row.teamId === teamId);
    if (!team) throw new RangeError(`${game.gameId} has no Team Game Stats for ${teamId}`);
    return Object.fromEntries(
      Object.entries(teamPointsToRow(team)).map(([column, value]) => [`${prefix}_${column}`, value]),
    );
  };
  return {
    game_id: game.gameId,
    home_team_id: game.homeTeamId,
    ...side('home', game.homeTeamId),
    away_team_id: game.awayTeamId,
    ...side('away', game.awayTeamId),
  };
}

/** A Week's rows sorted by `key`, keeping their order within a key, without the League, Season, and Week columns. */
function weekRows(rows: readonly object[], key: string): Row[] {
  return rows
    .map(row => {
      const { league_id: _league, season_id: _season, week: _week, ...rest } = row as Row;
      return rest;
    })
    .sort((a, b) => (String(a[key]) < String(b[key]) ? -1 : String(a[key]) > String(b[key]) ? 1 : 0));
}

/**
 * The export as JSON with one row per line: an object or array holding only plain values is written on one line, and
 * anything holding rows or lists opens across lines.
 */
export function seasonExportJson(value: unknown, indent = ''): string {
  if (!isNested(value)) return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    return `[\n${value.map(item => inner + seasonExportJson(item, inner)).join(',\n')}\n${indent}]`;
  }
  const entries = Object.entries(value as Row).map(
    ([key, item]) => `${inner}${JSON.stringify(key)}: ${seasonExportJson(item, inner)}`,
  );
  return `{\n${entries.join(',\n')}\n${indent}}`;
}

function isNested(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  return Object.values(value).some(item => typeof item === 'object' && item !== null);
}
