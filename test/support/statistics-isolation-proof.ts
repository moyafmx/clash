// Executed in an isolated copy that contains no TypeScript metric implementation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkStoredDatabase, checkStoredDatabaseStructure } from '../../src/db-validation.ts';
import type { GameStatsCalculator } from '../../src/game-records.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../../src/rows.ts';
import { buildClosingGameFixture, buildTurnoverSplitFixture } from './game-fixtures.ts';
import { insertUncheckedRows, withStoredGame } from './stored-game.ts';

const contract = JSON.parse(readFileSync('test/support/statistics-representation-contract.json', 'utf8'));
assert.deepEqual(playerGameStatsToRow(parsePlayerGameStatsRow(contract.player)), contract.player);
assert.deepEqual(teamGameStatsToRow(parseTeamGameStatsRow(contract.team)), contract.team);

for (const [index, fixture] of [
  buildClosingGameFixture(),
  buildTurnoverSplitFixture({ firstType: 'punt' }),
].entries()) {
  await withStoredGame(fixture, async db => {
    assert.deepEqual(await checkStoredDatabaseStructure(db), []);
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
    await insertUncheckedRows(
      db,
      'fact_player_game_stats',
      result.players.map(player => ({ ...playerGameStatsToRow(player) })),
    );
    for (const team of result.teams) {
      const row = teamGameStatsToRow(team);
      assert.deepEqual(parseTeamGameStatsRow(JSON.parse(JSON.stringify(row))), team);
    }
    await insertUncheckedRows(
      db,
      'fact_team_game_stats',
      result.teams.map(team => ({ ...teamGameStatsToRow(team) })),
    );
    const [summary] = await checkStoredDatabaseStructure(db);
    assert.deepEqual(summary.stats.players, result.players);
    assert.deepEqual(
      summary.stats.teams,
      [...result.teams].sort((a, b) => a.teamId.localeCompare(b.teamId)),
    );
    await checkStoredDatabase(db, calculate);
    await db.run("UPDATE fact_team_game_stats SET rush_yards = rush_yards + 1 WHERE team_id = 'CLE'");
    await checkStoredDatabaseStructure(db);
    await assert.rejects(checkStoredDatabase(db, calculate), /Game Stats disagree/);
    await db.run('DELETE FROM fact_team_game_stats');
    await assert.rejects(checkStoredDatabaseStructure(db), /Game Stats structure/);
  });
}
