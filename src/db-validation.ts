import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { DuckDBConnection } from '@duckdb/node-api';
import { checkGameRecords } from './game-records.ts';
import type { GameStatsCalculator, GameStatsInput, GameStatsResult } from './game-stat-contract.ts';
import {
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayerGameStatsRow,
  parsePlayerRow,
  parsePlayRow,
  parseTeamGameStatsRow,
} from './rows.ts';

async function checkRelationship(connection: DuckDBConnection, query: string, description: string): Promise<void> {
  const sql = readFileSync(new URL(`../database/${query}`, import.meta.url), 'utf8');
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
export interface StoredGameStats {
  records: GameStatsInput;
  stats: GameStatsResult;
}

/** Validate source records and summary structure without calculating any metrics. */
export async function checkStoredDatabaseStructure(connection: DuckDBConnection): Promise<StoredGameStats[]> {
  await checkStoredPlayStates(connection);
  await checkStoredEvents(connection);
  await checkRelationship(connection, 'validate-game-clocks.sql', 'Game Clock');
  async function rows<T>(table: string, parse: (value: unknown) => T): Promise<T[]> {
    return (await connection.runAndReadAll(`SELECT * FROM ${table}`)).getRowObjectsJson().map(parse);
  }
  const games = await rows('dim_games', parseGameRow);
  const players = await rows('dim_players', parsePlayerRow);
  const plays = await rows('fact_plays', parsePlayRow);
  const events = await rows('fact_events', parseEventRow);
  const states = await rows('fact_game_states', parseGameStateRow);
  const playerStats = await rows('fact_player_game_stats', parsePlayerGameStatsRow);
  const teamStats = await rows('fact_team_game_stats', parseTeamGameStatsRow);
  const summaries: StoredGameStats[] = [];
  for (const game of games) {
    const gamePlays = plays.filter(play => play.gameId === game.gameId);
    const gameStates = states.filter(state => state.gameId === game.gameId);
    const records = {
      game,
      plays: gamePlays,
      states: gameStates,
      events: events.filter(event => event.gameId === game.gameId),
      players,
      periodSeconds: null,
      isComplete: gameStates.some(state => state.playId === 999),
      kickoffReceivingTeamIds: new Map(
        gamePlays.filter(play => play.playType === 'kickoff').map(play => [play.playId, play.possessionTeamId]),
      ),
    };
    checkGameRecords(records);
    const storedPlayers = playerStats
      .filter(s => s.gameId === game.gameId)
      .sort((a, b) => a.playerId.localeCompare(b.playerId));
    const storedTeams = teamStats
      .filter(s => s.gameId === game.gameId)
      .sort((a, b) => a.teamId.localeCompare(b.teamId));
    if (storedPlayers.length || storedTeams.length) {
      if (!records.isComplete) throw new RangeError('Game Stats require a final Game State');
      const roster = players
        .filter(player => player.teamId === game.homeTeamId || player.teamId === game.awayTeamId)
        .sort((a, b) => a.playerId.localeCompare(b.playerId));
      const identity = (teamId: GameStatsResult['teams'][number]['teamId']) => ({
        gameId: game.gameId,
        week: game.week,
        teamId,
        opponentTeamId: teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId,
      });
      const expectedPlayers = roster.map(player => ({ ...identity(player.teamId), playerId: player.playerId }));
      const expectedTeams = [game.homeTeamId, game.awayTeamId].sort().map(identity);
      const identities = storedPlayers.map(({ gameId, week, teamId, opponentTeamId, playerId }) => ({
        gameId,
        week,
        teamId,
        opponentTeamId,
        playerId,
      }));
      const teamIdentities = storedTeams.map(({ gameId, week, teamId, opponentTeamId }) => ({
        gameId,
        week,
        teamId,
        opponentTeamId,
      }));
      if (!isDeepStrictEqual(identities, expectedPlayers) || !isDeepStrictEqual(teamIdentities, expectedTeams))
        throw new RangeError(`Game Stats structure disagrees with completed Game ${game.gameId}`);
      summaries.push({ records, stats: { players: storedPlayers, teams: storedTeams } });
    }
  }
  return summaries;
}

/** Formula auditing is explicit: callers select the calculation implementation. */
export async function checkStoredDatabase(connection: DuckDBConnection, calculate: GameStatsCalculator): Promise<void> {
  const summaries = await checkStoredDatabaseStructure(connection);
  for (const { records, stats } of summaries) {
    const expected = await calculate(records);
    const players = [...expected.players].sort((a, b) => a.playerId.localeCompare(b.playerId));
    const teams = [...expected.teams].sort((a, b) => a.teamId.localeCompare(b.teamId));
    if (!isDeepStrictEqual(stats.players, players) || !isDeepStrictEqual(stats.teams, teams))
      throw new RangeError(`Game Stats disagree with completed Game ${records.game.gameId}`);
  }
}
