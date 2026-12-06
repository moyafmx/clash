import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type LegacyRow, translateGame } from '../scripts/legacy-translation/translate-game.ts';
import { loadTranslatedGames } from '../scripts/translated-games.ts';
import { checkStoredDatabase } from '../src/db-validation.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayRow,
  playerToRow,
  playToRow,
  scheduledGameToRow,
} from '../src/rows.ts';
import { dbTest } from './support/db-test.ts';
import { buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { caseGame, casePlayers } from './support/play-cases.ts';
import { insertUncheckedRow, insertUncheckedRows, withTestDatabase } from './support/stored-game.ts';

dbTest('translated Game files load with their Game Stats and pass the database checks', async () => {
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
      await insertUncheckedRows(
        db,
        'dim_players',
        casePlayers.map(p => ({ ...playerToRow(p) })),
      );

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

const kneel = { type: 'kneel', t: 0, names: ['CLE qb'], yds: -1 };

function translateClockFixture(
  start: number,
  markers: readonly LegacyRow[],
  nextClock: number,
  { turnoverOnDowns = false } = {},
) {
  return translateGame(
    'clock-fixture',
    {
      result: {
        playByPlay: [
          { type: 'stat', pid: 0, t: 0, s: 'dummy' },
          { type: 'stat', pid: 100, t: 1, s: 'dummy' },
          { type: 'clock', clock: start, scrimmage: 35, t: 1 },
          { type: 'kickoff', t: 1, names: ['NE kicker'], yds: 65, touchback: true },
          { type: 'clock', clock: start, scrimmage: 35, t: 0, down: turnoverOnDowns ? 4 : 1, toGo: 10 },
          kneel,
          ...(turnoverOnDowns ? [{ type: 'turnoverOnDowns' }] : []),
          ...markers,
          turnoverOnDowns
            ? { type: 'clock', clock: nextClock, scrimmage: 66, t: 1, down: 1, toGo: 10 }
            : { type: 'clock', clock: nextClock, scrimmage: 34, t: 0, down: 2, toGo: 11 },
          turnoverOnDowns ? { ...kneel, t: 1, names: ['NE qb'] } : kneel,
        ],
      },
    },
    casePlayers.map(playerToRow),
    [{ ...gameToRow(caseGame), week: 1 }],
  );
}

function validateTranslation(result: ReturnType<typeof translateGame>) {
  checkGameRecords({
    game: parseGameRow(result.game),
    plays: result.plays.map(parsePlayRow),
    states: result.states.map(parseGameStateRow),
    events: result.events.map(parseEventRow),
    players: casePlayers,
    isComplete: true,
    periodSeconds: null,
    kickoffReceivingTeamIds: result.kickoffReceiving,
  });
}

test('legacy Timeout with a repeated snap timestamp becomes a standalone Clock Play', () => {
  const translated = translateClockFixture(
    15,
    [
      { type: 'timeouts', timeouts: [3, 2] },
      { type: 'timeout', clock: 15, t: 1, numLeft: 2, toStopClock: true },
    ],
    14.9,
  );
  validateTranslation(translated);
  const timeout = translated.events.find(event => event.event_name === 'timeout');
  assert.deepEqual([timeout?.event_details, timeout?.possession_team_id], ['opponent', caseGame.homeTeamId]);
  assert.deepEqual(
    translated.plays.slice(1, 4).map(play => [play.play_type, play.play_duration_seconds]),
    [
      ['rush', 6],
      ['clock', 0],
      ['rush', 894],
    ],
  );
  assert.equal(translated.states[2]?.away_timeouts, 3);
  assert.equal(translated.states[3]?.away_timeouts, 2);
  assert.match(translated.reports.flatMap(report => report.notes).join(' '), /Timeout timing inferred at 894s/);
});

test('legacy Timeout after a turnover on downs belongs to neither Drive', () => {
  const translated = translateClockFixture(
    15,
    [
      { type: 'timeouts', timeouts: [3, 2] },
      { type: 'timeout', clock: 15, t: 1, numLeft: 2, toStopClock: true },
    ],
    14.9,
    { turnoverOnDowns: true },
  );
  validateTranslation(translated);
  assert.deepEqual(
    translated.plays
      .slice(1, 4)
      .map(play => [play.play_type, play.possession_team_id, play.drive_number, play.play_order]),
    [
      ['rush', caseGame.homeTeamId, 1, 1],
      ['clock', caseGame.awayTeamId, null, null],
      ['rush', caseGame.awayTeamId, 2, 1],
    ],
  );
});

test('translation allocates known runoff and reports ambiguous Period timing', () => {
  const boundary = { type: 'quarter', quarter: 2, clock: 1.5 };
  const known = translateClockFixture(0.4, [{ type: 'clock', clock: 0.3 }, boundary], 1.5);
  const ambiguous = translateClockFixture(0.4, [boundary], 1.5);
  for (const result of [known, ambiguous]) {
    validateTranslation(result);
    assert.equal(result.events.find(event => event.play_id === 3)?.event_name, 'endOfQuarter');
  }
  assert.deepEqual(
    known.plays.slice(1, 3).map(play => play.play_duration_seconds),
    [6, 18],
  );
  assert.deepEqual(
    ambiguous.plays.slice(1, 3).map(play => play.play_duration_seconds),
    [24, 0],
  );
  assert.ok(ambiguous.reports.some(report => report.losses.some(loss => loss.kind === 'ambiguous Period runoff')));
});

test('a warning shares the corrected Clock after a six-second legacy field goal', () => {
  const snap = 124.225 / 60;
  const stopped = 118.225 / 60;
  const translated = translateGame(
    'field-goal-warning',
    {
      result: {
        playByPlay: [
          { type: 'stat', pid: 0, t: 0, s: 'dummy' },
          { type: 'stat', pid: 100, t: 1, s: 'dummy' },
          { type: 'clock', clock: 0.1, scrimmage: 35, t: 1 },
          { type: 'kickoff', t: 1, names: ['NE kicker'], yds: 65, touchback: true },
          { type: 'clock', clock: 0.1, scrimmage: 35, t: 0, down: 1, toGo: 10 },
          kneel,
          { type: 'quarter', quarter: 2, clock: snap },
          { type: 'clock', clock: snap, scrimmage: 65, t: 0, down: 4, toGo: 10 },
          { type: 'fieldGoalAttempt', clock: snap, names: ['CLE kicker'], t: 0, yds: 52 },
          { type: 'stat', t: 0, s: 'pts', amt: 3 },
          { type: 'fieldGoal', clock: snap, names: ['CLE kicker'], t: 0, yds: 52, made: true },
          { type: 'twoMinuteWarning', clock: stopped },
          { type: 'clock', clock: stopped, scrimmage: 35, t: 0, awaitingKickoff: 0 },
          { type: 'kickoff', clock: stopped, t: 0, names: ['CLE kicker'], yds: 65, touchback: true },
          { type: 'clock', clock: stopped, scrimmage: 35, t: 1, down: 1, toGo: 10 },
          { ...kneel, t: 1, names: ['NE qb'] },
        ],
      },
    },
    casePlayers.map(playerToRow),
    [{ ...gameToRow(caseGame), week: 1 }],
  );
  validateTranslation(translated);
  const kick = translated.plays.find(play => play.play_type === 'fieldGoal');
  assert.ok(kick);
  assert.equal(kick.play_duration_seconds, 5);
  const warningId = translated.events.find(event => event.event_name === 'twoMinuteWarning')?.play_id;
  assert.equal(warningId, kick.play_id + 1);
  assert.deepEqual(
    translated.states
      .filter(state => state.play_id === warningId || state.play_id === warningId + 1)
      .map(state => [state.clock_seconds_remaining, state.clock_run_stop_status]),
    [
      [120, 'stopped'],
      [120, 'stopped'],
    ],
  );
});

test('translation rejects a Timeout that disagrees with the calling Team balance', () => {
  assert.throws(
    () =>
      translateClockFixture(
        15,
        [
          { type: 'timeouts', timeouts: [3, 1] },
          { type: 'timeout', clock: 15, t: 1, numLeft: 1, toStopClock: true },
        ],
        14.9,
      ),
    /Timeout marker disagrees with the calling Team/,
  );
});
