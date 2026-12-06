import assert from 'node:assert/strict';
import { loadScheduledGames } from '../src/league-games.ts';
import { dbTest } from './support/db-test.ts';
import { insertUncheckedRow, withTestDatabase } from './support/stored-game.ts';

dbTest('a schedule rejects a second Week appearance and closes once a Game has started', async () => {
  await withTestDatabase(async connection => {
    await connection.run("INSERT INTO dim_seasons VALUES ('2026'); INSERT INTO dim_leagues VALUES ('A', '2026');");
    await loadScheduledGames(connection, [
      { scheduled_game_id: 'gm0001', season_id: '2026', week: 1, home_team_id: 'CLE', away_team_id: 'NE' },
    ]);
    await assert.rejects(
      loadScheduledGames(connection, [
        { scheduled_game_id: 'gm0002', season_id: '2026', week: 1, home_team_id: 'NE', away_team_id: 'CLE' },
      ]),
      /more than one Scheduled Game/,
    );
    await insertUncheckedRow(connection, 'dim_games', {
      game_id: 'gm0001',
      league_id: 'A',
      season_id: '2026',
      scheduled_game_id: 'gm0001',
      week: 1,
      home_team_id: 'CLE',
      away_team_id: 'NE',
    });
    await assert.rejects(
      loadScheduledGames(connection, [
        { scheduled_game_id: 'gm0002', season_id: '2026', week: 2, home_team_id: 'NE', away_team_id: 'CLE' },
      ]),
      /after a Game has started/,
    );
  });
});

dbTest('concurrent schedule loads cannot add two appearances for one Team in the same Week', async () => {
  await withTestDatabase(async (first, instance) => {
    const second = await instance.connect();
    try {
      await first.run("INSERT INTO dim_seasons VALUES ('TEST')");
      const results = await Promise.allSettled([
        loadScheduledGames(first, [
          { scheduled_game_id: 'gm0001', season_id: 'TEST', week: 1, home_team_id: 'CLE', away_team_id: 'NE' },
        ]),
        loadScheduledGames(second, [
          { scheduled_game_id: 'gm0002', season_id: 'TEST', week: 1, home_team_id: 'BUF', away_team_id: 'CLE' },
        ]),
      ]);
      assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
      const rejected = results.find(result => result.status === 'rejected');
      assert.match(String(rejected?.reason), /more than one Scheduled Game/);
      assert.deepEqual((await first.runAndReadAll('SELECT count(*) FROM dim_scheduled_games')).getRows(), [[1n]]);
    } finally {
      second.closeSync();
    }
  });
});
