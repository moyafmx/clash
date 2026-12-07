import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LeagueId } from '../src/football-entities.ts';
import { toGameFile, writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, prepareGame, simulateSeason } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { loadGameFiles, replaceLeagueGames } from '../src/league-games.ts';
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
type GameFileJson = { game: Record<string, unknown>; plays: Record<string, unknown>[] };

dbTest('a simulated Game agrees as TypeScript records and as DuckDB rows', async () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const [simulated] = simulateSeason({
    data: { ...data, scheduledGames: [scheduledGame] },
    seed: 1,
    settings: { leagueId: 'SIM1' as LeagueId },
  });
  assert.ok(simulated);
  const { records, stats } = simulated;
  assert.equal(records.game.gameId, scheduledGame.scheduledGameId);
  const events = records.events;

  const directory = mkdtempSync(join(tmpdir(), 'clash-season-'));
  try {
    writeGameFile(directory, toGameFile(records));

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
      assert.equal(await loadGameFiles(db, directory, calculateGameStats), 1);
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

dbTest('replacing a League with a malformed or foreign Game File keeps its stored Games', async () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const league = 'SIM1' as LeagueId;
  const [simulated] = simulateSeason({
    data: { ...data, scheduledGames: [scheduledGame] },
    seed: 1,
    settings: { leagueId: league },
  });
  assert.ok(simulated);
  const root = mkdtempSync(join(tmpdir(), 'clash-replace-'));
  try {
    const good = join(root, 'good');
    const file = writeGameFile(good, toGameFile(simulated.records));
    const malformed = join(root, 'malformed');
    const foreign = join(root, 'foreign');
    for (const [directory, change] of [
      [malformed, (game: GameFileJson) => Object.assign(game.plays[0] ?? {}, { play_type: 'bogus' })],
      [foreign, (game: GameFileJson) => Object.assign(game.game, { league_id: 'SIM2' })],
    ] as const) {
      const game = JSON.parse(readFileSync(file, 'utf8'));
      change(game);
      mkdirSync(directory);
      writeFileSync(join(directory, 'gm0001.new-format.json'), JSON.stringify(game));
    }
    const { players } = prepareGame(scheduledGame, { leagueId: league, players: data.players });
    await withTestDatabase(async db => {
      await db.run('INSERT INTO dim_seasons VALUES (?)', [data.seasonId]);
      await insertUncheckedRows(db, 'dim_scheduled_games', [{ ...scheduledGameToRow(scheduledGame) }]);
      await insertUncheckedRows(
        db,
        'dim_players',
        players.map(player => ({ ...playerToRow(player) })),
      );
      const stored = async () => (await db.runAndReadAll('SELECT count(*)::INT FROM dim_games')).getRows()[0]?.[0];
      assert.equal(
        await replaceLeagueGames(
          db,
          { leagueId: league, seasonId: data.seasonId, directory: good },
          calculateGameStats,
        ),
        1,
      );
      await assert.rejects(
        replaceLeagueGames(db, { leagueId: league, seasonId: data.seasonId, directory: malformed }, calculateGameStats),
      );
      assert.equal(await stored(), 1, 'a malformed Game File leaves the League stored');
      await assert.rejects(
        replaceLeagueGames(db, { leagueId: league, seasonId: data.seasonId, directory: foreign }, calculateGameStats),
        /League SIM2, not SIM1/,
      );
      assert.equal(await stored(), 1, "another League's Game File leaves the League stored");
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
