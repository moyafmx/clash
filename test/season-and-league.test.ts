import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { getOrCreateGame } from '../src/league-games.ts';
import { playerToRow, playToRow, teamGameStatsToRow } from '../src/rows.ts';
import { storeCompletedGame } from '../src/store-completed-game.ts';
import { buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { casePlayers } from './support/play-cases.ts';
import { insertRow } from './support/stored-game.ts';

test('a seed rebuild gives the default 2026 League its complete schedule and empty Game history', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'clash-season-seed-'));
  try {
    for (const source of ['data', 'sql']) symlinkSync(resolve(source), join(directory, source), 'dir');
    execFileSync(process.execPath, [resolve('scripts/rebuild-db.ts')], { cwd: directory, encoding: 'utf8' });
    const instance = await DuckDBInstance.create(join(directory, 'local-only/nonstop.duckdb'), {
      access_mode: 'READ_ONLY',
    });
    const db = await instance.connect();
    try {
      const leagues = (await db.runAndReadAll('SELECT league_id, season_id FROM dim_leagues')).getRows();
      assert.deepEqual(leagues, [['DEFAULT', '2026']]);
      const scheduled = (
        await db.runAndReadAll(
          'SELECT week, home_team_id, away_team_id FROM dim_scheduled_games WHERE season_id = ? ORDER BY ALL',
          ['2026'],
        )
      ).getRows();
      const original = (
        await db.runAndReadAll('SELECT week::INTEGER, home_team_id, away_team_id FROM read_json_auto(?) ORDER BY ALL', [
          resolve('data/games.json'),
        ])
      ).getRows();
      assert.equal(original.length, 272);
      assert.deepEqual(scheduled, original);
      for (const table of [
        'dim_games',
        'fact_plays',
        'fact_events',
        'fact_game_states',
        'fact_player_game_stats',
        'fact_team_game_stats',
      ]) {
        assert.deepEqual((await db.runAndReadAll(`SELECT count(*) FROM ${table}`)).getRows(), [[0n]], table);
      }
    } finally {
      db.closeSync();
      instance.closeSync();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('two Leagues record the same Scheduled Game independently and retries reuse the Game ID', async () => {
  const instance = await DuckDBInstance.create(':memory:');
  const db = await instance.connect();
  try {
    await db.run(readFileSync('sql/schema.sql', 'utf8'));
    await db.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
    );
    await db.run("INSERT INTO dim_seasons VALUES ('TEST'),('OTHER')");
    await db.run("INSERT INTO dim_leagues (league_id, season_id) VALUES ('FIRST','TEST'),('SECOND','TEST')");
    await db.run(
      "INSERT INTO dim_scheduled_games (season_id, scheduled_game_id, week, home_team_id, away_team_id) VALUES ('TEST','gm0001',1,'CLE','NE')",
    );
    for (const player of casePlayers) await insertRow(db, 'dim_players', { ...playerToRow(player) });

    const otherSeasonPlayer = { ...playerToRow(casePlayers[0]), season_id: 'OTHER', player_id: 'pl9999' };
    await insertRow(db, 'dim_players', otherSeasonPlayer);

    const first = await getOrCreateGame(db, 'FIRST', 'gm0001');
    const second = await getOrCreateGame(db, 'SECOND', 'gm0001');
    assert.notEqual(first.gameId, second.gameId);
    for (const game of [first, second]) {
      const fixture = buildPlayTypeGameFixture({ game, playType: 'kickoff', branch: ['kickoff', 'touchback'] });
      const openingPlay = playToRow(fixture.plays[0]);
      await assert.rejects(insertRow(db, 'fact_plays', { ...openingPlay, league_id: 'OTHER' }), /foreign key/i);
      await assert.rejects(insertRow(db, 'fact_plays', { ...openingPlay, main_player_id: 'pl9999' }), /foreign key/i);
      const teamStats = teamGameStatsToRow(calculateGameStats(fixture).teams[0]);
      await assert.rejects(insertRow(db, 'fact_team_game_stats', { ...teamStats, week: 2 }), /foreign key/i);
      if (game.gameId === first.gameId) {
        // Force a write failure in the last table and verify earlier writes roll back.
        await insertRow(db, 'fact_team_game_stats', { ...teamStats });
        await assert.rejects(storeCompletedGame(db, { ...fixture, gameId: game.gameId }), /duplicate key/i);
        for (const table of ['fact_plays', 'fact_events', 'fact_game_states', 'fact_player_game_stats']) {
          assert.deepEqual(
            (await db.runAndReadAll(`SELECT count(*) FROM ${table} WHERE game_id = ?`, [game.gameId])).getRows(),
            [[0n]],
            table,
          );
        }
        await db.run('DELETE FROM fact_team_game_stats WHERE game_id = ?', [game.gameId]);
      }
      assert.equal(await storeCompletedGame(db, { ...fixture, gameId: game.gameId }), 'stored');
      assert.equal(await storeCompletedGame(db, { ...fixture, gameId: game.gameId }), 'already-stored');
    }

    assert.equal((await getOrCreateGame(db, 'FIRST', 'gm0001')).gameId, first.gameId);
    for (const table of [
      'dim_games',
      'fact_plays',
      'fact_events',
      'fact_game_states',
      'fact_player_game_stats',
      'fact_team_game_stats',
    ]) {
      const rows = (
        await db.runAndReadAll(`SELECT DISTINCT league_id, season_id, game_id FROM ${table} ORDER BY league_id`)
      ).getRows();
      assert.deepEqual(
        rows,
        [
          ['FIRST', 'TEST', first.gameId],
          ['SECOND', 'TEST', second.gameId],
        ],
        table,
      );
    }
    await checkStoredDatabase(db, calculateGameStats);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
});
