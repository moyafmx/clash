import { checkGameRecords } from './game-records.ts';
import { calculateAdvancementStats } from './game-stat-advancement.ts';
import { calculateMetrics } from './game-stat-calculation.ts';
import { gameStatChronology } from './game-stat-chronology.ts';
import type { GameStatsInput, GameStatsResult } from './game-stat-contract.ts';
import { calculatePossessionStats } from './game-stat-possession.ts';
import type { GameState, PlayerGameStats } from './model.ts';

/** Calculate Player and Team metrics from one validated, completed Game and current rosters. */
export function calculateGameStats(input: GameStatsInput): GameStatsResult {
  checkGameRecords({ ...input, isComplete: true });
  const { game } = input;
  if (new Set(input.players.map(player => player.playerId)).size !== input.players.length)
    throw new RangeError('Duplicate Player in Team Rosters');
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const final = states.find(state => state.playId === 999);
  if (!final) throw new RangeError('Completed Game requires a final Game State');
  const chronology = gameStatChronology(input);
  const metrics = calculateMetrics(input, chronology);
  const advancement = calculateAdvancementStats(input, chronology);
  const possession = calculatePossessionStats(input, chronology);
  const periods: readonly GameState['period'][] = ['Q1', 'Q2', 'Q3', 'Q4', 'OT'];
  const teams = [game.homeTeamId, game.awayTeamId].map((teamId, index) => {
    const score = (state: GameState) => (teamId === game.homeTeamId ? state.homeScore : state.awayScore);
    const points = periods.map(period => {
      const start = states.findIndex(state => state.period === period);
      if (start === -1) return 0;
      const next = states.slice(start + 1).find(state => state.period !== period) ?? final;
      return score(next) - score(states[start]);
    });
    return {
      gameId: game.gameId,
      week: game.week,
      teamId,
      opponentTeamId: teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId,
      ...metrics.team(teamId),
      ...advancement.team(teamId),
      drives: possession[index].drives,
      driveStartYards: possession[index].driveStartYards,
      timeOfPossession: possession[index].timeOfPossession,
      points: score(final),
      pointsQ1: points[0],
      pointsQ2: points[1],
      pointsQ3: points[2],
      pointsQ4: points[3],
      pointsOt: points[4],
    };
  });
  const players = input.players
    .filter(player => player.teamId === game.homeTeamId || player.teamId === game.awayTeamId)
    .sort((a, b) => a.playerId.localeCompare(b.playerId))
    .map(player => {
      const stats = {
        gameId: game.gameId,
        week: game.week,
        playerId: player.playerId,
        teamId: player.teamId,
        opponentTeamId: player.teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId,
        ...metrics.player(player.playerId),
        snaps: null,
      };
      const gamesPlayed = Object.entries(stats).some(
        ([key, value]) => key !== 'week' && key !== 'snaps' && typeof value === 'number' && value !== 0,
      )
        ? 1
        : 0;
      return { ...stats, gamesPlayed } satisfies PlayerGameStats;
    });
  return { players, teams };
}
