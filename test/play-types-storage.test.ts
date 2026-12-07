import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkStoredDatabase } from '../src/db-validation.ts';
import type { PlayType } from '../src/football-entities.ts';
import { parseGame } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import {
  eventToRow,
  gameStateToRow,
  parseEventRow,
  parseGameStateRow,
  parsePlayRow,
  playerToRow,
  playToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { exportPlayTypeExamples } from './support/export-play-examples.ts';
import {
  buildImplicitTurnoverFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildTurnoverSplitFixture,
} from './support/game-fixtures.ts';
import { modelAdjustmentCases } from './support/model-adjustment-cases.ts';
import { caseGame, casePlayers, documentedBranches } from './support/play-cases.ts';
import {
  insertUncheckedGame,
  insertUncheckedRow,
  insertUncheckedRows,
  withTestDatabase,
} from './support/stored-game.ts';

dbTest(
  'every confirmed branch survives real DuckDB and JSON and the stored audit enforces football rules',
  async () => {
    await withTestDatabase(async db => {
      const expectedPlays = [];
      const expectedEvents = [];
      await db.run("INSERT INTO dim_seasons VALUES ('TEST')");
      await insertUncheckedRows(
        db,
        'dim_players',
        casePlayers.map(p => ({ ...playerToRow(p) })),
      );
      let count = 0;
      const types: PlayType[] = [
        'kickoff',
        'rush',
        'pass',
        'punt',
        'extraPoint',
        'fieldGoal',
        'twoPointConversion',
        'onsideKick',
        'interception',
        'fumble',
      ];
      for (const type of types)
        for (const { branch, caseOptions } of [
          ...documentedBranches(type).map(branch => ({ branch, caseOptions: undefined })),
          ...modelAdjustmentCases.filter(example => example.playType === type),
        ]) {
          const game = parseGame({
            ...caseGame,
            gameId: `gm${String(++count).padStart(4, '0')}`,
            leagueId: `CASE${count}`,
          });
          const fixture = buildPlayTypeGameFixture({ game, playType: type, branch, caseOptions });
          await insertUncheckedGame(db, game);
          await insertUncheckedRows(
            db,
            'fact_plays',
            fixture.plays.map(play => ({ ...playToRow(play) })),
          );
          expectedPlays.push(...fixture.plays);
          await insertUncheckedRows(
            db,
            'fact_events',
            fixture.events.map(event => ({ ...eventToRow(event) })),
          );
          expectedEvents.push(...fixture.events);
          await insertUncheckedRows(
            db,
            'fact_game_states',
            fixture.states.map(state => ({ ...gameStateToRow(state) })),
          );
        }
      assert.equal(count, 78 + modelAdjustmentCases.length);
      const rows = (await db.runAndReadAll('SELECT * FROM fact_plays ORDER BY game_id,play_id')).getRowObjectsJson();
      const eventRows = (
        await db.runAndReadAll('SELECT * FROM fact_events ORDER BY game_id,play_id,event_order')
      ).getRowObjectsJson();
      const decodedPlays: unknown[] = JSON.parse(JSON.stringify(rows));
      const decodedEvents: unknown[] = JSON.parse(JSON.stringify(eventRows));
      assert.deepEqual(decodedPlays.map(parsePlayRow), expectedPlays);
      assert.deepEqual(decodedEvents.map(parseEventRow), expectedEvents);
      await checkStoredDatabase(db, calculateGameStats);
      const directory = 'tmp/play-type-examples';
      await exportPlayTypeExamples({ connection: db, directory });
      const exportedPlays = [];
      const exportedEvents = [];
      const exportedStates = [];
      let exampleCount = 0;
      for (const type of types) {
        const document: unknown = JSON.parse(readFileSync(join(directory, 'json', `${type}.json`), 'utf8'));
        assert.ok(document && typeof document === 'object' && 'examples' in document && 'playType' in document);
        assert.equal(document.playType, type);
        assert.ok(Array.isArray(document.examples));
        const examples: unknown[] = document.examples;
        for (const example of examples) {
          assert.ok(
            example &&
              typeof example === 'object' &&
              'plays' in example &&
              'events' in example &&
              'gameStates' in example &&
              'targetPlayId' in example &&
              'branch' in example,
          );
          exampleCount++;
          assert.ok(Array.isArray(example.plays) && Array.isArray(example.events) && Array.isArray(example.gameStates));
          const playRows: unknown[] = example.plays;
          const eventRows: unknown[] = example.events;
          const gameStateRows: unknown[] = example.gameStates;
          exportedPlays.push(...playRows.map(parsePlayRow));
          exportedEvents.push(...eventRows.map(parseEventRow));
          exportedStates.push(...gameStateRows.map(parseGameStateRow));
          const target = playRows.map(parsePlayRow).find(play => play.playId === example.targetPlayId);
          assert.equal(target?.playType, type);
          assert.deepEqual(
            example.branch,
            eventRows
              .map(parseEventRow)
              .filter(event => event.playId === example.targetPlayId)
              .map(event => event.eventName),
          );
        }
      }
      assert.equal(exampleCount, count);
      const byPlay = (a: { gameId: string; playId: number }, b: { gameId: string; playId: number }) =>
        a.gameId.localeCompare(b.gameId) || a.playId - b.playId;
      exportedPlays.sort(byPlay);
      exportedEvents.sort((a, b) => byPlay(a, b) || a.eventOrder - b.eventOrder);
      exportedStates.sort(byPlay);
      assert.deepEqual(exportedPlays, expectedPlays);
      assert.deepEqual(exportedEvents, expectedEvents);
      const stateRows = (
        await db.runAndReadAll('SELECT * FROM fact_game_states ORDER BY game_id,play_id')
      ).getRowObjectsJson();
      assert.deepEqual(exportedStates, stateRows.map(parseGameStateRow));
      for (const table of ['fact_plays', 'fact_events', 'fact_game_states']) {
        const order = table === 'fact_events' ? 'game_id, play_id, event_order' : 'game_id, play_id';
        const columns = (await db.runAndReadAll(`DESCRIBE ${table}`)).getRowObjectsJson();
        const textColumns = columns
          .map(column => `CAST(${column.column_name} AS VARCHAR) AS ${column.column_name}`)
          .join(',');
        const expected = (
          await db.runAndReadAll(
            `SELECT ${textColumns} FROM ${table} ORDER BY ${order
              .split(',')
              .map(column => `${table}.${column.trim()}`)
              .join(',')}`,
          )
        ).getRowObjectsJson();
        const restored = (
          await db.runAndReadAll('SELECT * FROM read_csv(?, header=true, all_varchar=true)', [
            join(directory, 'csv', `${table}.csv`),
          ])
        ).getRowObjectsJson();
        assert.deepEqual(restored, expected, `${table} CSV must preserve every value, including NULL and zero`);
      }
      console.log(`Exported ${count} validated branches to ${directory}/ (JSON and CSV)`);
      await db.run("UPDATE fact_game_states SET possession_team_id='NE' WHERE game_id='gm0001' AND play_id=999");
      await assert.rejects(checkStoredDatabase(db, calculateGameStats), /final.*possession/i);
      await db.run("UPDATE fact_game_states SET possession_team_id='CLE' WHERE game_id='gm0001' AND play_id=999");
      await db.run('BEGIN TRANSACTION');
      await insertUncheckedGame(
        db,
        parseGame({
          gameId: 'gm0998',
          leagueId: 'CLOCK',
          seasonId: 'TEST',
          scheduledGameId: 'gm0001',
          week: 1,
          homeTeamId: 'CLE',
          awayTeamId: 'NE',
        }),
      );
      await insertUncheckedRow(db, 'fact_plays', {
        ...playToRow(expectedPlays[0]),
        game_id: 'gm0998',
        league_id: 'CLOCK',
        play_duration_seconds: 25,
        clock_run_stop_after_play: 'stopped',
      });
      await insertUncheckedRows(
        db,
        'fact_events',
        expectedEvents
          .filter(e => e.gameId === 'gm0001')
          .map(e => ({ ...eventToRow(e), game_id: 'gm0998', league_id: 'CLOCK' })),
      );
      await insertUncheckedRows(
        db,
        'fact_game_states',
        (await db.runAndReadAll("SELECT * FROM fact_game_states WHERE game_id='gm0001'"))
          .getRowObjectsJson()
          .map(state => ({
            ...gameStateToRow(parseGameStateRow(state)),
            game_id: 'gm0998',
            league_id: 'CLOCK',
          })),
      );
      await assert.rejects(checkStoredDatabase(db, calculateGameStats), /final.*Clock/i);
      await db.run('ROLLBACK');
      await db.run("UPDATE fact_events SET event_name='notAFootballEvent' WHERE game_id='gm0001' AND event_order=1");
      await assert.rejects(checkStoredDatabase(db, calculateGameStats), RangeError);
      await db.run("UPDATE fact_events SET event_name='kickoff' WHERE game_id='gm0001' AND event_order=1");
      await insertUncheckedGame(
        db,
        parseGame({
          gameId: 'gm0997',
          leagueId: 'BAD',
          seasonId: 'TEST',
          scheduledGameId: 'gm0001',
          week: 1,
          homeTeamId: 'CLE',
          awayTeamId: 'NE',
        }),
      );
      await insertUncheckedRow(db, 'fact_plays', {
        ...playToRow(expectedPlays[0]),
        game_id: 'gm0997',
        league_id: 'BAD',
        yard_gain: 0,
      });
      await insertUncheckedRows(
        db,
        'fact_events',
        expectedEvents
          .filter(e => e.gameId === 'gm0001')
          .map(event => ({ ...eventToRow(event), game_id: 'gm0997', league_id: 'BAD' })),
      );
      await insertUncheckedRows(
        db,
        'fact_game_states',
        (await db.runAndReadAll("SELECT * FROM fact_game_states WHERE game_id='gm0001'"))
          .getRowObjectsJson()
          .map(state => ({
            ...gameStateToRow(parseGameStateRow(state)),
            game_id: 'gm0997',
            league_id: 'BAD',
          })),
      );
      await assert.rejects(checkStoredDatabase(db, calculateGameStats), /Yard Gain/);
      await assert.rejects(db.run("UPDATE fact_plays SET drive_number=1 WHERE game_id='gm0001'"), /Constraint/);
    });
  },
);

dbTest('stored Rulebook outcomes permit turnover on downs and an unblocked missed Field Goal', async () => {
  for (const missedFieldGoal of [false, true]) {
    const fixture = buildImplicitTurnoverFixture({ missedFieldGoal });
    await withTestDatabase(async db => {
      await insertUncheckedGame(db, fixture.game);
      await insertUncheckedRows(
        db,
        'dim_players',
        fixture.players.map(p => ({ ...playerToRow(p) })),
      );
      await insertUncheckedRows(
        db,
        'fact_plays',
        fixture.plays.map(p => ({ ...playToRow(p) })),
      );
      await insertUncheckedRows(
        db,
        'fact_events',
        fixture.events.map(e => ({ ...eventToRow(e) })),
      );
      await insertUncheckedRows(
        db,
        'fact_game_states',
        fixture.states.map(s => ({ ...gameStateToRow(s) })),
      );
      await checkStoredDatabase(db, calculateGameStats);
    });
  }
});

dbTest(
  'stored penalties and split turnovers retain cancellation, copied states, and effective possession',
  async () => {
    const examples = [
      buildPenaltyGameFixture(),
      buildPenaltyGameFixture({ cancelTouchdown: true }),
      buildPenaltyGameFixture({ offset: true }),
      buildPenaltyGameFixture({ offset: true, unknownOffset: true }),
      buildTurnoverSplitFixture(),
    ];
    for (const fixture of examples) {
      await withTestDatabase(async db => {
        await insertUncheckedGame(db, fixture.game);
        await insertUncheckedRows(
          db,
          'dim_players',
          fixture.players.map(p => ({ ...playerToRow(p) })),
        );
        await insertUncheckedRows(
          db,
          'fact_plays',
          fixture.plays.map(p => ({ ...playToRow(p) })),
        );
        await insertUncheckedRows(
          db,
          'fact_events',
          fixture.events.map(e => ({ ...eventToRow(e) })),
        );
        await insertUncheckedRows(
          db,
          'fact_game_states',
          fixture.states.map(s => ({ ...gameStateToRow(s) })),
        );
        await checkStoredDatabase(db, calculateGameStats);
        const storedEvents = (await db.runAndReadAll('SELECT * FROM fact_events ORDER BY play_id,event_order'))
          .getRowObjectsJson()
          .map(parseEventRow);
        assert.deepEqual(storedEvents, fixture.events);
        const storedPlays = (await db.runAndReadAll('SELECT * FROM fact_plays ORDER BY play_id'))
          .getRowObjectsJson()
          .map(parsePlayRow);
        assert.deepEqual(storedPlays, fixture.plays);
        const cancelledScore = storedEvents.find(e => e.eventName === 'touchdown' && !e.isRecorded);
        if (cancelledScore) {
          const state = fixture.states.at(-1);
          assert.ok(state);
          assert.equal(state.homeScore, 0);
          assert.equal(state.awayScore, 0);
        }
        if (storedPlays[0].playType === 'interception') {
          assert.deepEqual(
            storedPlays.map(p => p.yardGain),
            [-5, -7],
          );
          assert.equal(storedPlays[1].driveNumber, null);
          const [original, copied] = fixture.states;
          assert.deepEqual(
            { ...copied, playId: original.playId, gameStateSequence: original.gameStateSequence },
            original,
          );
          await db.run('UPDATE fact_game_states SET yards_to_goal=yards_to_goal-1 WHERE play_id=2');
          await assert.rejects(checkStoredDatabase(db, calculateGameStats), /copied|possession_mismatch/);
        }
      });
    }
  },
);
