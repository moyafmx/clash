import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { parseGame } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { playerGameStatsToRow, playerToRow, playToRow, teamGameStatsToRow } from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers } from './support/play-cases.ts';
import { insertUncheckedRow, storeGame, withTestDatabase } from './support/stored-game.ts';

dbTest('a seed rebuild gives the default 2026 League its complete schedule and empty Game history', async () => {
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

dbTest('two Leagues record the same Scheduled Game independently', async () => {
  await withTestDatabase(async db => {
    await db.run("INSERT INTO dim_seasons VALUES ('TEST'),('OTHER')");
    await db.run("INSERT INTO dim_leagues (league_id, season_id) VALUES ('FIRST','TEST'),('SECOND','TEST')");
    const otherSeasonPlayer = { ...playerToRow(casePlayers[0]), season_id: 'OTHER', player_id: 'pl9999' };
    await insertUncheckedRow(db, 'dim_players', otherSeasonPlayer);

    const first = parseGame({ ...caseGame, leagueId: 'FIRST', gameId: 'gm0001' });
    const second = parseGame({ ...caseGame, leagueId: 'SECOND', gameId: 'gm0002' });
    for (const game of [first, second]) {
      const fixture = buildPlayTypeGameFixture({ game, playType: 'kickoff', branch: ['kickoff', 'touchback'] });
      await storeGame(db, fixture);
      const stats = calculateGameStats(fixture);
      const openingPlay = { ...playToRow(fixture.plays[0]), play_id: 2 };
      await assert.rejects(
        insertUncheckedRow(db, 'fact_plays', { ...openingPlay, league_id: 'OTHER' }),
        /foreign key/i,
      );
      await assert.rejects(
        insertUncheckedRow(db, 'fact_plays', { ...openingPlay, main_player_id: 'pl9999' }),
        /foreign key/i,
      );
      const teamStats = teamGameStatsToRow(stats.teams[0]);
      await assert.rejects(insertUncheckedRow(db, 'fact_team_game_stats', { ...teamStats, week: 2 }), /foreign key/i);
      for (const row of stats.players)
        await insertUncheckedRow(db, 'fact_player_game_stats', { ...playerGameStatsToRow(row) });
      for (const row of stats.teams)
        await insertUncheckedRow(db, 'fact_team_game_stats', { ...teamGameStatsToRow(row) });
    }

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
  });
});
