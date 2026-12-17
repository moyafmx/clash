// Executed in an isolated copy that contains no TypeScript metric implementation.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkStoredDatabase, checkStoredDatabaseStructure } from '../../src/db-validation.ts';
import type { GameStatsCalculator } from '../../src/game-records.ts';
import { calculateRankMetrics } from '../../src/rank-metrics.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../../src/rows.ts';
import { buildClosingGameFixture, buildTurnoverSplitFixture } from './game-fixtures.ts';
import { insertGameStats, withStoredGame } from './stored-game.ts';

const contract = JSON.parse(readFileSync('test/support/statistics-representation-contract.json', 'utf8'));
assert.deepEqual(playerGameStatsToRow(parsePlayerGameStatsRow(contract.player)), contract.player);
assert.deepEqual(teamGameStatsToRow(parseTeamGameStatsRow(contract.team)), contract.team);

for (const [index, fixture] of [
  buildClosingGameFixture(),
  buildTurnoverSplitFixture({ firstType: 'punt' }),
].entries()) {
  // Without the TypeScript calculator, fixtures carry Snap Counts only; the closing Game's touchdown rush is its one
  // Player First Down, which the stored check compares with the SQL Team reconstruction.
  if (index === 0)
    fixture.sidelineStats = fixture.sidelineStats.map(row =>
      row.playerId === 'pl1001' ? { ...row, rushFirstDowns: 1 } : row,
    );
  await withStoredGame(fixture, async db => {
    const calculate: GameStatsCalculator = async input => {
      const players = (await db.runAndReadAll(readFileSync('sql/stats/calculate-player-game-stats.sql', 'utf8')))
        .getRowObjectsJson()
        .map(parsePlayerGameStatsRow)
        .filter(row => row.gameId === input.game.gameId);
      const teams = (await db.runAndReadAll(readFileSync('sql/stats/calculate-team-game-stats.sql', 'utf8')))
        .getRowObjectsJson()
        .map(parseTeamGameStatsRow)
        .filter(row => row.gameId === input.game.gameId);
      return { players, teams };
    };
    // Before its Game Stats are stored, the completed Game passes the record checks but not the full check.
    const [pending] = await checkStoredDatabaseStructure(db);
    assert.equal(pending.stats, null);
    await assert.rejects(
      checkStoredDatabase(db, { gameStats: calculate, rankMetrics: calculateRankMetrics }),
      /has no stored Game Stats/,
    );
    const result = await calculate(fixture);
    assert.equal(result.players.length, fixture.players.length);
    if (index === 0) {
      assert.equal(result.teams[0].points, 7);
      assert.equal(result.teams[0].rushYards, 80);
      assert.equal(result.players.find(player => player.playerId === 'pl1001')?.rushYards, 80);
    }
    assert.deepEqual(
      result.teams.map(row => row.teamId),
      [fixture.game.homeTeamId, fixture.game.awayTeamId],
    );
    for (const player of result.players) {
      const row = playerGameStatsToRow(player);
      assert.deepEqual(parsePlayerGameStatsRow(JSON.parse(JSON.stringify(row))), player);
    }
    for (const team of result.teams) {
      const row = teamGameStatsToRow(team);
      assert.deepEqual(parseTeamGameStatsRow(JSON.parse(JSON.stringify(row))), team);
    }
    await insertGameStats(db, result);
    const [summary] = await checkStoredDatabaseStructure(db);
    assert.ok(summary.stats);
    assert.deepEqual(summary.stats.players, result.players);
    assert.deepEqual(
      summary.stats.teams,
      [...result.teams].sort((a, b) => a.teamId.localeCompare(b.teamId)),
    );
    await checkStoredDatabase(db, { gameStats: calculate, rankMetrics: calculateRankMetrics });
    await db.run("UPDATE fact_team_game_stats SET rush_yards = rush_yards + 1 WHERE team_id = 'CLE'");
    await checkStoredDatabaseStructure(db);
    await assert.rejects(
      checkStoredDatabase(db, { gameStats: calculate, rankMetrics: calculateRankMetrics }),
      /Game Stats disagree/,
    );
    await db.run('DELETE FROM fact_team_game_stats');
    await assert.rejects(checkStoredDatabaseStructure(db), /Game Stats structure/);
  });
}
