import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Game,
  type LeagueId,
  type Player,
  parseGame,
  type ScheduledGame,
  type SeasonId,
  type Team,
  type TeamId,
} from '../football-entities.ts';
import { parsePlayerRow, parseScheduledGameRow, parseTeamRow } from '../rows.ts';
import { REGULATION_PERIOD_SECONDS } from '../rulebook/clock.ts';

export interface SeasonData {
  seasonId: SeasonId;
  teams: readonly Team[];
  players: readonly Player[];
  scheduledGames: readonly ScheduledGame[];
}

function rows(file: string): Record<string, unknown>[] {
  const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(data)) throw new TypeError(`${file}: expected an array of rows`);
  return data;
}

/** The seed Teams, Players, and schedule. Seed Player rows carry no Season, so they take the given one. */
export function loadSeasonData(options: { directory?: string; seasonId?: string } = {}): SeasonData {
  const { directory = 'data', seasonId = '2026' } = options;
  const players = rows(join(directory, 'players.json')).map(row => parsePlayerRow({ season_id: seasonId, ...row }));
  return {
    seasonId: seasonId as SeasonId,
    teams: rows(join(directory, 'teams.json')).map(parseTeamRow),
    players,
    scheduledGames: rows(join(directory, 'games.json')).map(row =>
      parseScheduledGameRow({ scheduled_game_id: row.game_id, ...row }),
    ),
  };
}

/** The League's Game for a Scheduled Game, with 15-minute Periods unless `periodSeconds` says otherwise, and both Team Rosters. */
export function prepareGame(
  scheduledGame: ScheduledGame,
  options: { leagueId: LeagueId; players: readonly Player[]; periodSeconds?: number },
): { game: Game; rosters: ReadonlyMap<TeamId, readonly Player[]>; players: readonly Player[] } {
  const game = parseGame({
    ...scheduledGame,
    leagueId: options.leagueId,
    gameId: scheduledGame.scheduledGameId,
    periodSeconds: options.periodSeconds ?? REGULATION_PERIOD_SECONDS,
  });
  const teams = [game.homeTeamId, game.awayTeamId];
  const players = options.players.filter(player => player.seasonId === game.seasonId && teams.includes(player.teamId));
  const rosters = new Map(teams.map(team => [team, players.filter(player => player.teamId === team)]));
  return { game, rosters, players };
}
