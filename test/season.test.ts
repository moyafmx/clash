import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LeagueId } from '../src/football-entities.ts';
import { readGameFile, writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, prepareGame, simulateSeason } from '../src/game-simulation.ts';
import { loadGameFiles } from '../src/league-games.ts';
import {
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayerGameStatsRow,
  parsePlayRow,
  parseTeamGameStatsRow,
  playerToRow,
  scheduledGameToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { checkStatsRoundTrips, insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

const data = loadSeasonData();

dbTest('a simulated Game agrees as TypeScript records, as its Game File, and as DuckDB rows', async () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const [simulated] = simulateSeason({
    data: { ...data, scheduledGames: [scheduledGame] },
    seed: 1,
    settings: { leagueId: 'SIM1' as LeagueId, periodSeconds: 900 },
  });
  assert.ok(simulated);
  const { records, stats } = simulated;
  assert.equal(records.game.gameId, scheduledGame.scheduledGameId);
  const events = records.events ?? [];

  const directory = mkdtempSync(join(tmpdir(), 'clash-season-'));
  try {
    const file = readGameFile(
      writeGameFile(directory, { game: records.game, plays: records.plays, events, gameStates: records.states }),
    );
    assert.deepEqual(file.game, records.game);
    assert.deepEqual(file.plays, records.plays);
    assert.deepEqual(file.events, events);
    assert.deepEqual(file.gameStates, records.states);

    const { players } = prepareGame(scheduledGame, { leagueId: 'SIM1' as LeagueId, players: data.players });
    await withTestDatabase(async db => {
      await db.run('INSERT INTO dim_seasons VALUES (?)', [records.game.seasonId]);
      await db.run('INSERT INTO dim_leagues VALUES (?, ?)', [records.game.leagueId, records.game.seasonId]);
      await insertUncheckedRows(db, 'dim_scheduled_games', [{ ...scheduledGameToRow(scheduledGame) }]);
      await insertUncheckedRows(
        db,
        'dim_players',
        players.map(player => ({ ...playerToRow(player) })),
      );
      assert.equal(await loadGameFiles(db, directory), 1);
      const rows = async (sql: string) => (await db.runAndReadAll(sql)).getRowObjectsJson();
      assert.deepEqual((await rows('SELECT * FROM dim_games')).map(parseGameRow), [records.game]);
      assert.deepEqual((await rows('SELECT * FROM fact_plays ORDER BY play_id')).map(parsePlayRow), records.plays);
      assert.deepEqual(
        (await rows('SELECT * FROM fact_events ORDER BY play_id, event_order')).map(parseEventRow),
        events,
      );
      assert.deepEqual(
        (await rows('SELECT * FROM fact_game_states ORDER BY game_state_sequence')).map(parseGameStateRow),
        records.states,
      );
      assert.deepEqual(
        (await rows('SELECT * FROM fact_team_game_stats'))
          .map(parseTeamGameStatsRow)
          .sort((a, b) => a.teamId.localeCompare(b.teamId)),
        [...stats.teams].sort((a, b) => a.teamId.localeCompare(b.teamId)),
      );
      assert.deepEqual(
        (await rows('SELECT * FROM fact_player_game_stats'))
          .map(parsePlayerGameStatsRow)
          .sort((a, b) => a.playerId.localeCompare(b.playerId)),
        [...stats.players].sort((a, b) => a.playerId.localeCompare(b.playerId)),
      );
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  await checkStatsRoundTrips([{ ...records, events }]);
});
