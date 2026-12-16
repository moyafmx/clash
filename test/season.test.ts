import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LeagueId } from '../src/football-entities.ts';
import { gameFileRecords, readGameFile, toGameFile, writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, prepareGame, simulateGame, simulateSeason } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { loadGameFiles, replaceLeagueGames } from '../src/league-games.ts';
import {
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayerGameStatsRow,
  parsePlayerInjuryRow,
  parsePlayRow,
  parseTeamGameStatsRow,
  playerToRow,
  scheduledGameToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { checkStatsRoundTrips, insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

const data = loadSeasonData();
type GameFileJson = {
  game: Record<string, unknown>;
  plays: Record<string, unknown>[];
  injuries: Record<string, unknown>[];
};

dbTest('a simulated Game agrees as TypeScript records and as DuckDB rows', async () => {
  const scheduledGame = data.scheduledGames[0];
  assert.ok(scheduledGame);
  const [simulated] = simulateSeason({
    data: { ...data, scheduledGames: [scheduledGame] },
    seed: 1,
    settings: { leagueId: 'SIM1' as LeagueId },
  });
  assert.ok(simulated);
  const { records, stats, injuries } = simulated;
  assert.equal(records.game.gameId, scheduledGame.scheduledGameId);
  assert.ok(injuries.length > 0, 'seed 1 hurts a Player in gm0001');
  const events = records.events;

  const directory = mkdtempSync(join(tmpdir(), 'clash-season-'));
  try {
    writeGameFile(directory, toGameFile(records, injuries));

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
        (await rows('SELECT * FROM fact_injury_players ORDER BY play_id')).map(parsePlayerInjuryRow),
        injuries,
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
  await checkStatsRoundTrips([{ ...records, events, injuries }]);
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
    const file = writeGameFile(good, toGameFile(simulated.records, simulated.injuries));
    const malformed = join(root, 'malformed');
    const foreign = join(root, 'foreign');
    const wrongInjuryType = join(root, 'wrong-injury-type');
    const wrongInjuryWeek = join(root, 'wrong-injury-week');
    const shift = (injury: Record<string, unknown> | undefined) => {
      assert.ok(injury, 'seed 1 hurts a Player in gm0001');
      return Object.assign(injury, { injury_week_start: 2, injury_week_end: Number(injury.injury_week_end) + 1 });
    };
    for (const [directory, change] of [
      [malformed, (game: GameFileJson) => Object.assign(game.plays[0] ?? {}, { play_type: 'bogus' })],
      [foreign, (game: GameFileJson) => Object.assign(game.game, { league_id: 'SIM2' })],
      [
        wrongInjuryType,
        (game: GameFileJson) => {
          const injury = game.injuries[0];
          assert.ok(injury);
          injury.injury_type = injury.injury_type === 'Achilles' ? 'Knee' : 'Achilles';
        },
      ],
      [wrongInjuryWeek, (game: GameFileJson) => shift(game.injuries[0])],
    ] as const) {
      const game = JSON.parse(readFileSync(file, 'utf8'));
      change(game);
      mkdirSync(directory);
      writeFileSync(join(directory, 'gm0001.game.json'), JSON.stringify(game));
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
      await assert.rejects(
        replaceLeagueGames(
          db,
          { leagueId: league, seasonId: data.seasonId, directory: wrongInjuryType },
          calculateGameStats,
        ),
        /Player injury\/Event relationship violations/,
        'an injury row must match its injury Event',
      );
      await assert.rejects(
        replaceLeagueGames(
          db,
          { leagueId: league, seasonId: data.seasonId, directory: wrongInjuryWeek },
          calculateGameStats,
        ),
        'an injury starts in the Week of its Game',
      );

      const teamStats = async (leagueId: string) =>
        (
          await db.runAndReadAll(
            'SELECT * EXCLUDE (league_id) FROM fact_team_game_stats WHERE league_id = ? ORDER BY team_id',
            [leagueId],
          )
        ).getRowsJson();
      await replaceLeagueGames(db, { leagueId: league, seasonId: data.seasonId, directory: good }, calculateGameStats);
      const first = await teamStats(league);
      const second = 'SIM2' as LeagueId;
      const [again] = simulateSeason({
        data: { ...data, scheduledGames: [scheduledGame] },
        seed: 1,
        settings: { leagueId: second },
      });
      assert.ok(again);
      const secondDirectory = join(root, 'second');
      writeGameFile(secondDirectory, toGameFile(again.records, again.injuries));
      assert.equal(
        await replaceLeagueGames(
          db,
          { leagueId: second, seasonId: data.seasonId, directory: secondDirectory },
          calculateGameStats,
        ),
        1,
      );
      assert.equal(first.length, 2);
      assert.deepEqual(await teamStats(second), first, 'the same Game gets the same stats in another League');
      assert.deepEqual(await teamStats(league), first, "storing a League leaves another League's stats as they were");
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

dbTest('a stored League rejects a Player who plays in a Week his injury keeps him out', async () => {
  const league = 'SIM1' as LeagueId;
  // Find a Week 1 injury whose Player, simulated without carried injuries, plays his Team's Week 2 Game.
  const position = new Map(data.players.map(player => [player.playerId, player.detailedPosition]));
  const found = (() => {
    for (const first of data.scheduledGames.filter(game => game.week === 1)) {
      const week1 = simulateGame({
        scheduledGame: first,
        players: data.players,
        seed: 1,
        settings: { leagueId: league },
      });
      for (const injury of week1.injuries) {
        if (['QB', 'K', 'P'].includes(position.get(injury.playerId) ?? '')) continue;
        const second = data.scheduledGames.find(
          game => game.week === 2 && [game.homeTeamId, game.awayTeamId].includes(injury.teamId),
        );
        if (!second) continue;
        const week2 = simulateGame({
          scheduledGame: second,
          players: data.players,
          seed: 1,
          settings: { leagueId: league },
        });
        if (week2.records.events.some(event => [event.mainPlayerId, event.relatedPlayerId].includes(injury.playerId)))
          return { week1, week2, injury };
      }
    }
    return undefined;
  })();
  assert.ok(found, 'a Week 1 injured Player plays in Week 2 when injuries are not carried');
  const { week1, week2, injury } = found;
  // Every other Week 1 injury heals at once, so only the chosen Player is out in Week 2.
  const healed = week1.injuries.map(row => ({ ...row, injuryWeekEnd: 1, totalInjuryWeeks: 0 }));
  const outThroughWeek2 = week1.injuries.map((row, index) =>
    row === injury ? { ...row, injuryWeekEnd: 2, totalInjuryWeeks: 1 } : healed[index],
  );
  const root = mkdtempSync(join(tmpdir(), 'clash-out-'));
  try {
    for (const [name, injuries] of [
      ['healed', healed],
      ['out', outThroughWeek2],
    ] as const) {
      writeGameFile(join(root, name), toGameFile(week1.records, injuries));
      writeGameFile(join(root, name), toGameFile(week2.records, week2.injuries));
    }
    await withTestDatabase(async db => {
      await db.run('INSERT INTO dim_seasons VALUES (?)', [data.seasonId]);
      await insertUncheckedRows(
        db,
        'dim_scheduled_games',
        [week1, week2].map(({ records }) => ({ ...scheduledGameToRow(records.game) })),
      );
      await insertUncheckedRows(
        db,
        'dim_players',
        data.players.map(player => ({ ...playerToRow(player) })),
      );
      const replace = (name: string) =>
        replaceLeagueGames(
          db,
          { leagueId: league, seasonId: data.seasonId, directory: join(root, name) },
          calculateGameStats,
        );
      assert.equal(await replace('healed'), 2);
      await assert.rejects(replace('out'), /out_player_plays/);
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

dbTest('a kickoff return turnover with a declined flag survives JSON and SQL round trips', async () => {
  const scheduledGame = data.scheduledGames.find(g => g.scheduledGameId === 'gm0158');
  const first = data.scheduledGames[0];
  assert.ok(first);
  assert.ok(scheduledGame);
  const { records, injuries, stats } = simulateGame({
    // The round-trip helper places its first game in week 1. Keep injury weeks aligned.
    scheduledGame: { ...scheduledGame, week: first.week },
    players: data.players,
    seed: 6,
    settings: { leagueId: 'SIM1' as LeagueId },
  });
  const directory = mkdtempSync(join(tmpdir(), 'clash-return-'));
  try {
    const file = readGameFile(writeGameFile(directory, toGameFile(records, injuries)));
    const restored = gameFileRecords(file, records.players);
    assert.deepEqual(restored.events, records.events);
    assert.deepEqual(calculateGameStats(restored), stats);
    assert.ok(restored.events);
    await checkStatsRoundTrips([{ ...restored, events: restored.events, injuries: file.injuries }]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
