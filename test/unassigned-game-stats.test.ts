import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseTeamGameStats } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { parseTeamGameStatsRow, teamGameStatsToRow } from '../src/rows.ts';
import { checkStatsRoundTrip, withStoredGame } from './support/game-stats-db.ts';
import { buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';

const unassignedProperties = ['unassignedPenalties', 'unassignedPenaltyYards', 'unassignedSafeties'];
const unassignedColumns = ['unassigned_penalties', 'unassigned_penalty_yards', 'unassigned_safeties'];

test('completed-Game Team records expose only the three reachable unassigned metrics across storage and JSON', async () => {
  const fixture = buildPenaltyAttributionFixture({ unnamed: true });
  const { teams } = calculateGameStats(fixture);
  for (const team of teams) {
    assert.deepEqual(
      Object.keys(team)
        .filter(key => key.startsWith('unassigned'))
        .sort(),
      unassignedProperties,
    );
    assert.deepEqual(parseTeamGameStats(JSON.parse(JSON.stringify(team))), team);
    const row = teamGameStatsToRow(team);
    assert.deepEqual(
      Object.keys(row)
        .filter(key => key.startsWith('unassigned_'))
        .sort(),
      unassignedColumns,
    );
    assert.deepEqual(parseTeamGameStatsRow(JSON.parse(JSON.stringify(row))), team);
  }
  assert.partialDeepStrictEqual(teams[0], {
    penalties: 1,
    penaltyYards: 10,
    unassignedPenalties: 1,
    unassignedPenaltyYards: 10,
    unassignedSafeties: 0,
  });
  await withStoredGame(fixture, async db => {
    const columns = (
      await db.runAndReadAll(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'fact_team_game_stats' ORDER BY column_name",
      )
    ).getRowObjectsJson();
    assert.deepEqual(
      columns.map(row => String(row.column_name)).filter(key => key.startsWith('unassigned_')),
      unassignedColumns,
    );
    const rows = (
      await db.runAndReadAll(readFileSync('database/calculate-team-game-stats.sql', 'utf8'))
    ).getRowObjectsJson();
    for (const row of rows)
      assert.deepEqual(
        Object.keys(row)
          .filter(key => key.startsWith('unassigned_'))
          .sort(),
        unassignedColumns,
      );
    assert.deepEqual(rows.map(parseTeamGameStatsRow), teams);
  });
  await checkStatsRoundTrip(fixture);
});

test('a zero-yard unnamed accepted foul keeps its count without adding penalty yards', async () => {
  const fixture = buildPenaltyAttributionFixture({ unnamed: true, yards: 0 });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    penalties: 1,
    penaltyYards: 0,
    unassignedPenalties: 1,
    unassignedPenaltyYards: 0,
    unassignedSafeties: 0,
  });
  await checkStatsRoundTrip(fixture);
});
