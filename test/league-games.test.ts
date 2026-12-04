import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { getOrCreateGame, loadScheduledGames } from '../src/league-games.ts';

test('two Leagues create independent Games and retry with their original Game ID', async () => {
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    await connection.run(readFileSync('sql/schema.sql', 'utf8'));
    await connection.run(`INSERT INTO dim_teams VALUES ('CLE', 'tm01', 'Browns', 'Cleveland'),
      ('NE', 'tm02', 'Patriots', 'New England');
      INSERT INTO dim_seasons VALUES ('2026'), ('2027');
      INSERT INTO dim_leagues VALUES ('A', '2026'), ('B', '2026'), ('C', '2027');`);
    await loadScheduledGames(connection, [
      { scheduled_game_id: 'gm0001', season_id: '2026', week: 1, home_team_id: 'CLE', away_team_id: 'NE' },
    ]);
    await assert.rejects(
      loadScheduledGames(connection, [
        { scheduled_game_id: 'gm0002', season_id: '2026', week: 1, home_team_id: 'NE', away_team_id: 'CLE' },
      ]),
      /more than one Scheduled Game/,
    );
    const a = await getOrCreateGame(connection, 'A', 'gm0001');
    const b = await getOrCreateGame(connection, 'B', 'gm0001');
    assert.notEqual(a.gameId, b.gameId);
    assert.equal(a.leagueId, 'A');
    assert.equal(b.leagueId, 'B');
    assert.equal(a.seasonId, '2026');
    assert.equal(a.homeTeamId, 'CLE');
    await assert.rejects(
      loadScheduledGames(connection, [
        { scheduled_game_id: 'gm0002', season_id: '2026', week: 2, home_team_id: 'NE', away_team_id: 'CLE' },
      ]),
      /after a Game has started/,
    );
    assert.deepEqual(await getOrCreateGame(connection, 'A', 'gm0001'), a);
    await assert.rejects(getOrCreateGame(connection, 'C', 'gm0001'), /Scheduled Game/);
    assert.equal((await connection.runAndReadAll('SELECT * FROM dim_games')).getRows().length, 2);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
});

test('concurrent schedule loads cannot add two appearances for one Team in the same Week', async () => {
  const instance = await DuckDBInstance.create(':memory:');
  const first = await instance.connect();
  const second = await instance.connect();
  try {
    await first.run(readFileSync('sql/schema.sql', 'utf8'));
    await first.run(`INSERT INTO dim_teams VALUES ('CLE', 'tm01', 'Browns', 'Cleveland'),
      ('NE', 'tm02', 'Patriots', 'New England'), ('BUF', 'tm03', 'Bills', 'Buffalo');
      INSERT INTO dim_seasons VALUES ('TEST');`);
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
    first.closeSync();
    second.closeSync();
    instance.closeSync();
  }
});
