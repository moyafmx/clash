import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { type DuckDBConnection, type DuckDBListValue, listValue } from '@duckdb/node-api';
import type { GameIdentity } from './football-entities/shared.ts';
import { checkOneGamePerTeamPerWeek } from './football-entities.ts';
import { readGames } from './game-files.ts';
import {
  checkGameRecords,
  type GameRecords,
  type GameStatsCalculator,
  type GameStatsResult,
  gameRecords,
} from './game-records.ts';
import { checkStoredRankMetrics } from './rank-metrics.ts';
import { parsePlayerGameStatsRow, parsePlayerRow, parseScheduledGameRow, parseTeamGameStatsRow } from './rows.ts';
import { opposingTeamOf } from './rulebook/shared.ts';

async function checkRelationship(connection: DuckDBConnection, query: string, description: string): Promise<void> {
  const sql = readFileSync(new URL(`../sql/validation/${query}`, import.meta.url), 'utf8');
  const violations = (await connection.runAndReadAll(sql)).getRows();
  if (violations.length)
    throw new RangeError(`${description} relationship violations: ${violations.map(row => row.join(':')).join(', ')}`);
}
/** Checks completed batches; SQL primary keys already enforce uniqueness on both sides. */
export async function checkStoredPlayStates(connection: DuckDBConnection): Promise<void> {
  await checkRelationship(connection, 'validate-play-states.sql', 'Play/Game State');
}
export async function checkStoredEvents(connection: DuckDBConnection): Promise<void> {
  await checkRelationship(connection, 'validate-events.sql', 'Play/Event');
  await checkRelationship(connection, 'validate-action-teams.sql', 'Action/Game Teams');
}
/**
 * Each completed stored Game's Sideline Stats agree with the SQL Team reconstruction (ADR-0011): per Team, the
 * Players' Rushing First Downs equal its rushing first downs, their Passing and Receiving First Downs each equal its
 * passing first downs, and their Rushing and Passing Fourth Down Conversions add up to its Fourth Down Conversions.
 */
export async function checkStoredSidelineStats(connection: DuckDBConnection): Promise<void> {
  const teamSql = readFileSync(new URL('../sql/stats/calculate-team-game-stats.sql', import.meta.url), 'utf8');
  const teams = (await connection.runAndReadAll(teamSql)).getRowObjectsJson().map(parseTeamGameStatsRow);
  const sumSql = readFileSync(new URL('../sql/validation/sum-sideline-stats.sql', import.meta.url), 'utf8');
  const sums = (await connection.runAndReadAll(sumSql)).getRowObjectsJson();
  const players = new Map(sums.map(row => [`${row.league_id}/${row.game_id}/${row.team_id}`, row]));
  for (const team of teams) {
    const sum = players.get(`${team.leagueId}/${team.gameId}/${team.teamId}`);
    const totals = [
      ['Rushing First Downs', sum?.rush, team.firstDownsRush],
      ['Passing First Downs', sum?.pass, team.firstDownsPass],
      ['Receiving First Downs', sum?.receiving, team.firstDownsPass],
      ['Fourth Down Conversions', sum?.fourth, team.fourthDownConversions],
    ] as const;
    for (const [name, recorded, reconstructed] of totals)
      if (Number(recorded ?? 0) !== reconstructed)
        throw new RangeError(
          `${team.gameId}: ${team.teamId}'s Player ${name} add up to ${Number(recorded ?? 0)}, not ${reconstructed}`,
        );
  }
}

/** A completed stored Game and its stored Game Stats; null before they are loaded. */
interface StoredGameStats {
  records: GameRecords;
  stats: GameStatsResult | null;
}

/** A SQL condition, with its one parameter, that keeps only the rows of `games` in a table keyed by League and Game. */
export function storedGamesFilter(games: readonly GameIdentity[]): { where: string; games: DuckDBListValue } {
  return {
    where: "league_id || '/' || game_id IN (SELECT unnest(?::VARCHAR[]))",
    games: listValue(games.map(game => `${game.leagueId}/${game.gameId}`)),
  };
}

/**
 * Validate source records, and the structure of any stored Game Stats, without calculating any metrics. Game Stats
 * may not be stored yet at this stage; `checkStoredDatabase` requires them. The SQL relationship checks cover the
 * whole database; with `games`, the per-Game checks cover only those Games.
 */
export async function checkStoredDatabaseStructure(
  connection: DuckDBConnection,
  games?: readonly GameIdentity[],
): Promise<StoredGameStats[]> {
  await checkStoredPlayStates(connection);
  await checkStoredEvents(connection);
  await checkRelationship(connection, 'validate-game-clocks.sql', 'Game Clock');
  await checkRelationship(connection, 'validate-injuries.sql', 'Player injury/Event');
  async function rows<T>(table: string, parse: (value: unknown) => T): Promise<T[]> {
    return (await connection.runAndReadAll(`SELECT * FROM ${table}`)).getRowObjectsJson().map(parse);
  }
  const scope = games && storedGamesFilter(games);
  async function gameRows<T>(table: string, parse: (value: unknown) => T): Promise<T[]> {
    if (!scope) return rows(table, parse);
    const sql = `SELECT * FROM ${table} WHERE ${scope.where}`;
    return (await connection.runAndReadAll(sql, [scope.games])).getRowObjectsJson().map(parse);
  }
  const storedGames = await readGames(connection, scope);
  checkOneGamePerTeamPerWeek(await rows('dim_scheduled_games', parseScheduledGameRow));
  const players = await rows('dim_players', parsePlayerRow);
  const playerStats = await gameRows('fact_player_game_stats', parsePlayerGameStatsRow);
  const teamStats = await gameRows('fact_team_game_stats', parseTeamGameStatsRow);
  const byGame = <T extends GameIdentity>(rows: readonly T[]) => {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
      const key = `${row.leagueId}/${row.seasonId}/${row.gameId}`;
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
    return (game: GameIdentity): T[] => groups.get(`${game.leagueId}/${game.seasonId}/${game.gameId}`) ?? [];
  };
  const playerStatsOf = byGame(playerStats);
  const teamStatsOf = byGame(teamStats);
  const summaries: StoredGameStats[] = [];
  for (const stored of storedGames) {
    const { game } = stored;
    const records = gameRecords({ ...stored, players: players.filter(player => player.seasonId === game.seasonId) });
    checkGameRecords(records);
    const storedPlayers = [...playerStatsOf(game)].sort((a, b) => a.playerId.localeCompare(b.playerId));
    const storedTeams = [...teamStatsOf(game)].sort((a, b) => a.teamId.localeCompare(b.teamId));
    if (!records.isComplete) {
      if (storedPlayers.length || storedTeams.length) throw new RangeError('Game Stats require a final Game State');
    } else if (storedPlayers.length || storedTeams.length) {
      const roster = records.players
        .filter(player => player.teamId === game.homeTeamId || player.teamId === game.awayTeamId)
        .sort((a, b) => a.playerId.localeCompare(b.playerId));
      const identity = (teamId: GameStatsResult['teams'][number]['teamId']) => ({
        gameId: game.gameId,
        leagueId: game.leagueId,
        seasonId: game.seasonId,
        week: game.week,
        teamId,
        opponentTeamId: opposingTeamOf(game, teamId),
      });
      const expectedPlayers = roster.map(player => ({ ...identity(player.teamId), playerId: player.playerId }));
      const expectedTeams = [game.homeTeamId, game.awayTeamId].sort().map(identity);
      const identities = storedPlayers.map(
        ({ gameId, leagueId, seasonId, week, teamId, opponentTeamId, playerId }) => ({
          gameId,
          leagueId,
          seasonId,
          week,
          teamId,
          opponentTeamId,
          playerId,
        }),
      );
      const teamIdentities = storedTeams.map(({ gameId, leagueId, seasonId, week, teamId, opponentTeamId }) => ({
        gameId,
        leagueId,
        seasonId,
        week,
        teamId,
        opponentTeamId,
      }));
      if (!isDeepStrictEqual(identities, expectedPlayers) || !isDeepStrictEqual(teamIdentities, expectedTeams))
        throw new RangeError(`Game Stats structure disagrees with completed Game ${game.gameId}`);
      summaries.push({ records, stats: { players: storedPlayers, teams: storedTeams } });
    } else summaries.push({ records, stats: null });
  }
  return summaries;
}

/** Every completed stored Game must have Game Stats equal to the selected calculation's. Rank Metrics are recalculated
 * from the stored Team Game Stats. With `games`, only those Games are recalculated. */
export async function checkStoredDatabase(
  connection: DuckDBConnection,
  calculate: GameStatsCalculator,
  games?: readonly GameIdentity[],
): Promise<void> {
  const summaries = await checkStoredDatabaseStructure(connection, games);
  await checkStoredSidelineStats(connection);
  for (const { records, stats } of summaries) {
    if (!stats) throw new RangeError(`Completed Game ${records.game.gameId} has no stored Game Stats`);
    const expected = await calculate(records);
    const players = [...expected.players].sort((a, b) => a.playerId.localeCompare(b.playerId));
    const teams = [...expected.teams].sort((a, b) => a.teamId.localeCompare(b.teamId));
    if (!isDeepStrictEqual(stats.players, players) || !isDeepStrictEqual(stats.teams, teams))
      throw new RangeError(`Game Stats disagree with completed Game ${records.game.gameId}`);
  }
  await checkStoredRankMetrics(connection);
}
