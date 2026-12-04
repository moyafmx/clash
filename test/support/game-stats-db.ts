import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkStoredDatabase } from '../../src/db-validation.ts';
import { calculateGameStats } from '../../src/game-stats.ts';
import {
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  teamGameStatsToRow,
} from '../../src/rows.ts';
import { insertRow, withStoredGame } from './stored-game.ts';

export { insertRow, withStoredGame } from './stored-game.ts';

export async function checkStatsRoundTrip(fixture: Parameters<typeof withStoredGame>[0]) {
  const expected = calculateGameStats(fixture);
  await withStoredGame(fixture, async db => {
    const players = (
      await db.runAndReadAll(readFileSync('sql/stats/calculate-player-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    const teams = (
      await db.runAndReadAll(readFileSync('sql/stats/calculate-team-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    assert.deepEqual(players.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(teams.map(parseTeamGameStatsRow), expected.teams);
    for (const row of players)
      await insertRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(parsePlayerGameStatsRow(row)) });
    for (const row of teams)
      await insertRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(parseTeamGameStatsRow(row)) });
    const storedPlayers = (
      await db.runAndReadAll('SELECT * FROM fact_player_game_stats ORDER BY player_id')
    ).getRowObjectsJson();
    assert.deepEqual(storedPlayers.map(parsePlayerGameStatsRow), expected.players);
    assert.deepEqual(
      JSON.parse(JSON.stringify(expected.players.map(playerGameStatsToRow))).map(parsePlayerGameStatsRow),
      expected.players,
    );
    assert.deepEqual(JSON.parse(JSON.stringify(teams)).map(parseTeamGameStatsRow), expected.teams);
    await checkStoredDatabase(db, calculateGameStats);
  });
  return expected;
}
