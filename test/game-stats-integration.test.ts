import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseEvent, parseGame, parseGameState, parsePlay } from '../src/model.ts';
import {
  eventToRow,
  gameStateToRow,
  gameToRow,
  parsePlayerGameStatsRow,
  parseTeamGameStatsRow,
  playerGameStatsToRow,
  playToRow,
  teamGameStatsToRow,
} from '../src/rows.ts';
import {
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildTurnoverSplitFixture,
  checkClosingGameFixture,
} from './support/game-fixtures.ts';
import { checkStatsRoundTrip, insertRow, withStoredGame } from './support/game-stats-db.ts';
import { caseGame } from './support/play-cases.ts';

test('mixed scoring, kicking, returns and defense produce independently expected completed-Game totals', async () => {
  const fixture = buildClosingGameFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams, [
    {
      teamId: 'CLE',
      points: 7,
      rushAttempts: 1,
      rushYards: 80,
      rushLong: 80,
      rushTouchdowns: 1,
      kickoffs: 1,
      kickReturns: 1,
      tacklesSolo: 2,
      xpAttempts: 1,
      xpMade: 1,
    },
    {
      teamId: 'NE',
      points: 3,
      rushAttempts: 1,
      rushYards: 8,
      rushLong: 8,
      rushTouchdowns: 0,
      kickoffs: 1,
      kickReturns: 1,
      tacklesSolo: 1,
      xpAttempts: 0,
      xpMade: 0,
    },
  ]);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1001'),
    { rushYards: 80, rushLong: 80, rushTouchdowns: 1 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1100'),
    { rushYards: 8, rushLong: 8 },
  );
  assert.deepEqual(
    stats.players.map(p => p.playerId),
    fixture.players.map(p => p.playerId).sort(),
  );
  assert.equal(stats.teams.length, 2);
  for (const player of stats.players) {
    assert.equal(player.snaps, null);
    assert.equal(
      player.gamesPlayed,
      ['pl1001', 'pl1100', 'pl1101', 'pl1003', 'pl1103', 'pl1006', 'pl1106'].includes(player.playerId) ? 1 : 0,
    );
  }
  assert.deepEqual(
    calculateGameStats({
      ...fixture,
      events: [...fixture.events].reverse(),
      plays: [...fixture.plays].reverse(),
      players: [...fixture.players].reverse(),
      states: [...fixture.states].reverse(),
    }),
    stats,
  );
  await checkStatsRoundTrip(fixture);
});

test('mixed Game rows reconcile every shared additive metric with explicit unassigned contributions', async () => {
  for (const fixture of [
    buildClosingGameFixture(),
    buildTurnoverSplitFixture(),
    buildTurnoverSplitFixture({ firstType: 'punt' }),
    buildTurnoverSplitFixture({ firstType: 'fieldGoal' }),
    buildPenaltyGameFixture(),
    buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'pass',
      branch: ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    }),
  ]) {
    const stats = calculateGameStats(fixture);
    const players = stats.players.map(playerGameStatsToRow);
    for (const team of stats.teams.map(teamGameStatsToRow)) {
      for (const [name, unassigned] of Object.entries(team)) {
        if (!name.startsWith('unassigned_')) continue;
        const metric = name.slice('unassigned_'.length);
        if (metric.endsWith('_long')) {
          assert.ok(unassigned === null || typeof unassigned === 'number');
          continue;
        }
        assert.equal(typeof unassigned, 'number', name);
        const assigned = players
          .filter(p => p.team_id === team.team_id)
          .reduce((sum, p) => {
            const value = p[metric as keyof typeof p];
            assert.equal(typeof value, 'number', metric);
            return sum + Number(value);
          }, 0);
        assert.equal(team[metric as keyof typeof team], assigned + Number(unassigned), `${team.team_id} ${metric}`);
      }
      assert.equal(
        team.pass_yards,
        players.filter(p => p.team_id === team.team_id).reduce((sum, p) => sum + p.receiving_yards, 0) +
          team.unassigned_pass_yards,
      );
      assert.equal(
        team.pass_completions,
        players.filter(p => p.team_id === team.team_id).reduce((sum, p) => sum + p.receptions, 0) +
          team.unassigned_pass_completions,
      );
    }
    assert.deepEqual(calculateGameStats(fixture), stats);
    await checkStatsRoundTrip(fixture);
  }
});

test('SQL recomputation isolates two completed Games sharing Players and Play identifiers', async () => {
  const first = buildClosingGameFixture();
  const original = buildTurnoverSplitFixture();
  const second = {
    ...original,
    game: parseGame({ ...original.game, gameId: 'gm0002', week: 2 }),
    plays: original.plays.map(p => parsePlay({ ...p, gameId: 'gm0002' })),
    events: original.events.map(e => parseEvent({ ...e, gameId: 'gm0002' })),
    states: original.states.map(s => parseGameState({ ...s, gameId: 'gm0002' })),
  };
  checkClosingGameFixture(second);
  const expected = [calculateGameStats(first), calculateGameStats(second)];
  await withStoredGame(first, async db => {
    await insertRow(db, 'dim_games', { ...gameToRow(second.game) });
    for (const p of second.plays) await insertRow(db, 'fact_plays', { ...playToRow(p) });
    for (const e of second.events) await insertRow(db, 'fact_events', { ...eventToRow(e) });
    for (const s of second.states) await insertRow(db, 'fact_game_states', { ...gameStateToRow(s) });
    for (let repetition = 0; repetition < 2; repetition++) {
      const players = (await db.runAndReadAll(readFileSync('database/calculate-player-game-stats.sql', 'utf8')))
        .getRowObjectsJson()
        .map(parsePlayerGameStatsRow);
      const teams = (await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8')))
        .getRowObjectsJson()
        .map(parseTeamGameStatsRow);
      assert.deepEqual(
        players,
        expected.flatMap(s => s.players),
      );
      assert.deepEqual(
        teams,
        expected.flatMap(s => s.teams),
      );
      assert.deepEqual(JSON.parse(JSON.stringify(teams.map(teamGameStatsToRow))).map(parseTeamGameStatsRow), teams);
    }
  });
});
