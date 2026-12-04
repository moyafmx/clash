import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadTranslatedGames } from '../scripts/translated-games.ts';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { eventToRow, gameStateToRow, gameToRow, playerToRow, playToRow, scheduledGameToRow } from '../src/rows.ts';
import { buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers } from './support/play-cases.ts';
import { insertUncheckedRow, withTestDatabase } from './support/stored-game.ts';

test('translated Game files load with their Game Stats and pass the database checks', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'clash-translated-'));
  try {
    const fixture = buildPlayTypeGameFixture({ game: caseGame, playType: 'kickoff', branch: ['kickoff', 'touchback'] });
    mkdirSync(join(directory, 'week-1'));
    writeFileSync(
      join(directory, 'week-1', '001-CLE-vs-NE.new-format.json'),
      JSON.stringify({
        game: gameToRow(fixture.game),
        plays: fixture.plays.map(playToRow),
        events: fixture.events.map(eventToRow),
        gameStates: fixture.states.map(gameStateToRow),
      }),
    );
    writeFileSync(join(directory, 'week-1', '001-CLE-vs-NE.translation-log.json'), '[]');
    await withTestDatabase(async db => {
      await db.run('INSERT INTO dim_seasons VALUES (?)', [caseGame.seasonId]);
      await db.run('INSERT INTO dim_leagues VALUES (?, ?)', [caseGame.leagueId, caseGame.seasonId]);
      await insertUncheckedRow(db, 'dim_scheduled_games', { ...scheduledGameToRow(caseGame) });
      for (const p of casePlayers) await insertUncheckedRow(db, 'dim_players', { ...playerToRow(p) });

      assert.equal(await loadTranslatedGames(db, directory), 1);
      const count = async (table: string) =>
        Number((await db.runAndReadAll(`SELECT count(*) FROM ${table}`)).getRows()[0][0]);
      assert.equal(await count('dim_games'), 1);
      assert.equal(await count('fact_plays'), fixture.plays.length);
      assert.equal(await count('fact_events'), fixture.events.length);
      assert.equal(await count('fact_game_states'), fixture.states.length);
      assert.equal(await count('fact_team_game_stats'), 2);
      assert.ok((await count('fact_player_game_stats')) > 0);
      await checkStoredDatabase(db, calculateGameStats);
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
