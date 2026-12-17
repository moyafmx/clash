import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { type DuckDBConnection, type DuckDBListValue, listValue } from '@duckdb/node-api';
import { type GameIdentity, isLeagueId, isSeasonId } from './football-entities/shared.ts';
import { checkOneGamePerTeamPerWeek } from './football-entities.ts';
import { readGames } from './game-files.ts';
import {
  checkGameRecords,
  type GameRecords,
  type GameStatsCalculator,
  type GameStatsResult,
  gameRecords,
} from './game-records.ts';
import {
  LEAGUE_TEAMS,
  RANK_METRICS,
  RANK_TABLES,
  type RankMetricsCalculator,
  type RankMetricsInput,
  rankMetricsSql,
} from './rank-metrics.ts';
import {
  parsePlayerGameStatsRow,
  parsePlayerRow,
  parseScheduledGameRow,
  parseTeamGameStatsRow,
  parseTeamRow,
} from './rows.ts';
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

/** The calculations `checkStoredDatabase` audits the stored statistics against; commands pass the TypeScript ones. */
export interface StatsCalculators {
  gameStats: GameStatsCalculator;
  rankMetrics: RankMetricsCalculator;
}

/** Every completed stored Game must have Game Stats equal to the selected calculation's. Rank Metrics are recalculated
 * from the stored Team Game Stats, by the SQL and by the selected calculation. With `games`, only those Games' Game
 * Stats are recalculated. */
export async function checkStoredDatabase(
  connection: DuckDBConnection,
  calculate: StatsCalculators,
  games?: readonly GameIdentity[],
): Promise<void> {
  const summaries = await checkStoredDatabaseStructure(connection, games);
  await checkStoredSidelineStats(connection);
  for (const { records, stats } of summaries) {
    if (!stats) throw new RangeError(`Completed Game ${records.game.gameId} has no stored Game Stats`);
    const expected = await calculate.gameStats(records);
    const players = [...expected.players].sort((a, b) => a.playerId.localeCompare(b.playerId));
    const teams = [...expected.teams].sort((a, b) => a.teamId.localeCompare(b.teamId));
    if (!isDeepStrictEqual(stats.players, players) || !isDeepStrictEqual(stats.teams, teams))
      throw new RangeError(`Game Stats disagree with completed Game ${records.game.gameId}`);
  }
  await checkStoredRankMetrics(connection, calculate.rankMetrics);
}

/** Each Division's and Conference's ranks in a Week must be exactly 1 to its Team count in the League. */
async function checkStandingRanks(connection: DuckDBConnection, table: string): Promise<void> {
  for (const [rank, group, label] of [
    ['division_rank', ['conference', 'division'], "Division ranks are not 1 to the Division's Team count"],
    ['conference_rank', ['conference'], "Conference ranks are not 1 to the Conference's Team count"],
  ] as const) {
    const invalid = (
      await connection.runAndReadAll(
        `SELECT ranked.league_id, ranked.season_id, ranked.week, ${group.map(column => `team.${column}`).join(', ')}
         FROM ${table} AS ranked
         JOIN dim_teams AS team USING (team_id)
         GROUP BY ALL
         HAVING min(${rank}) <> 1 OR max(${rank}) <> count(*) OR count(DISTINCT ${rank}) <> count(*)
         ORDER BY ALL`,
      )
    ).getRows();
    if (invalid.length)
      throw new RangeError(
        `${label}: ${invalid.map(([league, season, week, ...group]) => [league, season, `Week ${week}`, ...group].join(' ')).join(', ')}`,
      );
  }
}

/**
 * Checks both Rank Metric tables: no rank above the League's Team count, Division and Conference ranks running 1 to
 * their Team count, and every row equal to both its SQL recalculation and `calculate`'s from the stored Team Game Stats, so a changed, missing, or extra row (such as one for an incomplete Week) fails.
 * Every League is recalculated, so a League whose complete Weeks have no rows fails.
 */
export async function checkStoredRankMetrics(
  connection: DuckDBConnection,
  calculate: RankMetricsCalculator,
): Promise<void> {
  const ranks = RANK_METRICS.flatMap(({ name }) => [`${name}_total_rank`, `${name}_per_game_rank`]);
  const where = (row: unknown[]) => `${row[0]} Week ${row[1]} ${row[2]}`;
  for (const rankTable of RANK_TABLES) {
    const table = rankTable.name;
    const aboveTeams = (
      await connection.runAndReadAll(
        `WITH league_teams AS (SELECT league_id, count(*) AS teams FROM (${LEAGUE_TEAMS}) GROUP BY league_id)
         SELECT ranked.league_id, ranked.week, ranked.team_id, league_teams.teams
         FROM ${table} AS ranked
         LEFT JOIN league_teams ON league_teams.league_id = ranked.league_id
         WHERE greatest(${ranks.map(rank => `coalesce(${rank}, 0)`).join(', ')}) > coalesce(league_teams.teams, 0)
         ORDER BY ALL`,
      )
    ).getRows();
    if (aboveTeams.length)
      throw new RangeError(
        `${table}: rank above the League's ${aboveTeams[0][3]} Teams: ${aboveTeams.map(where).join(', ')}`,
      );
    if (rankTable.standings) await checkStandingRanks(connection, table);
    const expected = rankMetricsSql(rankTable);
    const differences = (
      await connection.runAndReadAll(
        `SELECT league_id, week, team_id FROM ((${expected}) EXCEPT (SELECT * FROM ${table}))
         UNION
         SELECT league_id, week, team_id FROM ((SELECT * FROM ${table}) EXCEPT (${expected}))
         ORDER BY ALL`,
      )
    ).getRows();
    if (differences.length)
      throw new RangeError(`${table} disagrees with its recalculation: ${differences.map(where).join(', ')}`);
  }
  await checkRankMetricsCalculation(connection, calculate);
}

/** Each stored League's records the Rank Metric calculation reads, by League ID. */
export async function readRankMetricsInputs(connection: DuckDBConnection): Promise<RankMetricsInput[]> {
  const read = async (sql: string, ...values: string[]) =>
    (await connection.runAndReadAll(sql, values)).getRowObjectsJson();
  const teams = (await read('SELECT * FROM dim_teams')).map(parseTeamRow);
  const inputs: RankMetricsInput[] = [];
  for (const { league_id: leagueId, season_id: seasonId } of await read(
    'SELECT league_id, season_id FROM dim_leagues ORDER BY league_id',
  )) {
    if (!isLeagueId(leagueId) || !isSeasonId(seasonId))
      throw new RangeError(`Malformed League ${leagueId} of Season ${seasonId}`);
    inputs.push({
      leagueId,
      seasonId,
      teams,
      scheduledGames: (await read('SELECT * FROM dim_scheduled_games WHERE season_id = ?', seasonId)).map(
        parseScheduledGameRow,
      ),
      teamGameStats: (await read('SELECT * FROM fact_team_game_stats WHERE league_id = ?', leagueId)).map(
        parseTeamGameStatsRow,
      ),
    });
  }
  return inputs;
}

/**
 * Each stored League's Rank Metric tables must equal `calculate`'s rows from its stored schedule and Team Game Stats,
 * row for row and column for column, so the SQL and the supplied calculation cannot drift apart.
 */
export async function checkRankMetricsCalculation(
  connection: DuckDBConnection,
  calculate: RankMetricsCalculator,
): Promise<void> {
  for (const input of await readRankMetricsInputs(connection)) {
    const calculated = calculate(input);
    for (const { name } of RANK_TABLES) {
      const stored = (
        await connection.runAndReadAll(`SELECT * FROM ${name} WHERE league_id = ? ORDER BY week, team_id`, [
          input.leagueId,
        ])
      ).getRowObjectsJson();
      const expected = calculated[name];
      const differs = Array.from({ length: Math.max(stored.length, expected.length) }, (_, index) => index).find(
        index => !isDeepStrictEqual(stored[index], expected[index]),
      );
      if (differs !== undefined) {
        const row = stored[differs] ?? expected[differs];
        throw new RangeError(
          `${name} disagrees with its calculation: ${input.leagueId} Week ${row?.week} ${row?.team_id}`,
        );
      }
    }
  }
}
