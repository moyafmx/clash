import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unassignedMetricEvidence } from '../scripts/generate-stat-representation.ts';
import { buildPlayTypeGameFixture } from './support/game-fixtures.ts';
import { checkStatsRoundTrip } from './support/game-stats-db.ts';
import { buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';
import { caseGame } from './support/play-cases.ts';

type Witness = {
  fixture: () => ReturnType<typeof buildPlayTypeGameFixture>;
  team: string;
  expected: Record<string, number>;
};
const witnesses = new Map<string, Witness>([
  [
    'unnamed-accepted-foul',
    {
      fixture: () => buildPenaltyAttributionFixture({ unnamed: true }),
      team: 'CLE',
      expected: { penalties: 1, penaltyYards: 10 },
    },
  ],
  [
    'blocked-punt-safety',
    {
      fixture: () =>
        buildPlayTypeGameFixture({
          game: caseGame,
          playType: 'punt',
          initialYardsToGoal: 93,
          branch: ['snap', 'punt', 'puntBlocked', 'puntRecovered', 'tackleInbounds', 'safety'],
        }),
      team: 'NE',
      expected: { safeties: 1 },
    },
  ],
]);

const evidenceEntries = Object.entries(unassignedMetricEvidence);
for (const name of new Set(evidenceEntries.map(([, evidence]) => evidence.witness))) {
  test(`reachability evidence: ${name}`, async () => {
    const witness = witnesses.get(name);
    assert.ok(witness, `Missing validated witness: ${name}`);
    const result = await checkStatsRoundTrip(witness.fixture());
    const team = result.teams.find(row => row.teamId === witness.team);
    assert.ok(team);
    for (const [metric, evidence] of evidenceEntries) {
      if (evidence.witness !== name) continue;
      assert.ok(evidence.reason.trim() && evidence.validation.trim(), `Explain reachability for ${metric}`);
      const expected: number | undefined = witness.expected[metric];
      assert.ok(typeof expected === 'number' && expected > 0, `No independently expected credit for ${metric}`);
      const unassigned = `unassigned${metric[0].toUpperCase()}${metric.slice(1)}`;
      assert.equal(Object.entries(team).find(([key]) => key === unassigned)?.[1], expected);
      const assigned = result.players
        .filter(player => player.teamId === team.teamId)
        .reduce((sum, player) => {
          const value = Object.entries(player).find(([key]) => key === metric)?.[1];
          assert.equal(typeof value, 'number');
          return sum + Number(value);
        }, 0);
      assert.equal(Object.entries(team).find(([key]) => key === metric)?.[1], assigned + expected);
    }
  });
}
