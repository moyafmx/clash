import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calculateGameStats } from '../src/game-stats.ts';
import { loadGameFiles, loadScheduledGames } from '../src/league-games.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  playerSnapCountToRow,
  playerToRow,
  playToRow,
  scheduledGameToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers } from './support/play-cases.ts';
import { insertUncheckedRow, insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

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

dbTest('Game Files in subfolders load with their Game Stats and pass the database checks', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'clash-game-files-'));
  try {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, playType: 'kickoff', branch: ['kickoff', 'touchback'] });
    mkdirSync(join(directory, 'week-1'));
    writeFileSync(
      join(directory, 'week-1', '001-CLE-vs-NE.game.json'),
      JSON.stringify({
        game: gameToRow(fixture.game),
        plays: fixture.plays.map(playToRow),
        events: fixture.events.map(eventToRow),
        gameStates: fixture.states.map(gameStateToRow),
        snaps: fixture.snaps.map(playerSnapCountToRow),
      }),
    );
    await withTestDatabase(async db => {
      await db.run('INSERT INTO dim_seasons VALUES (?)', [caseGame.seasonId]);
      await db.run('INSERT INTO dim_leagues VALUES (?, ?)', [caseGame.leagueId, caseGame.seasonId]);
      await insertUncheckedRow(db, 'dim_scheduled_games', { ...scheduledGameToRow(caseGame) });
      await insertUncheckedRows(
        db,
        'dim_players',
        casePlayers.map(p => ({ ...playerToRow(p) })),
      );

      assert.equal(await loadGameFiles(db, directory, calculateGameStats), 1);
      const count = async (table: string) =>
        Number((await db.runAndReadAll(`SELECT count(*) FROM ${table}`)).getRows()[0][0]);
      assert.equal(await count('dim_games'), 1);
      assert.equal(await count('fact_plays'), fixture.plays.length);
      assert.equal(await count('fact_events'), fixture.events.length);
      assert.equal(await count('fact_game_states'), fixture.states.length);
      assert.equal(await count('fact_team_game_stats'), 2);
      assert.ok((await count('fact_player_game_stats')) > 0);
      // The one-Game Season's Week is complete, so both Teams are ranked.
      assert.equal(await count('fact_team_rank_metrics'), 2);
      assert.equal(await count('fact_team_rank_metrics_allowed'), 2);
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
