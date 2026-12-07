import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionContext, generateKneel, generateRush } from '../src/action-generator.ts';
import type { LeagueId } from '../src/football-entities.ts';
import { loadSeasonData, prepareGame } from '../src/game-simulation.ts';
import { preparePersonnel } from '../src/personnel.ts';
import { createRandom } from '../src/random.ts';
import type { GameStateValues } from '../src/rulebook/types.ts';
import { createRulebook } from '../src/rulebook.ts';
import { documentedBranches } from './support/play-cases.ts';

const data = loadSeasonData();
const scheduledGame = data.scheduledGames[0];
assert.ok(scheduledGame);
const { game, rosters } = prepareGame(scheduledGame, { leagueId: 'SIM1' as LeagueId, players: data.players });
const rulebook = createRulebook({ game, toss: () => 'home' });
const branches = new Set(
  [...documentedBranches('rush'), ...documentedBranches('fumble')].map(branch =>
    branch.join(' → ').replace(/\([ABT]\)/g, ''),
  ),
);

/**
 * The branch tables list base forms. The shared rules also allow an optional `tackleAssist` before a named tackle,
 * and named out-of-bounds or touchdown endings after a recovery or return, so those reduce to the base form.
 */
function baseForm(names: readonly string[]): string {
  const kept = names.filter(name => name !== 'tackleAssist');
  const last = kept.length - 1;
  if (['fumbleRecovered', 'fumbleReturn'].includes(kept[last - 1] ?? '') && kept[last] !== 'tackleInbounds')
    kept[last] = 'tackleInbounds';
  return kept.join(' → ');
}

test('5,000 seeded rushing actions follow documented Rush or Fumble branches and the Rulebook accepts them', () => {
  const random = createRandom(4);
  const { personnel } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
  const seen = new Map<string, number>();
  const undocumented = new Set<string>();
  for (let index = 0; index < 5000; index++) {
    const yardsToGoal = random.int(1, 99);
    const down = random.int(1, 4) as 1 | 2 | 3 | 4;
    const offense = random.chance(0.5) ? game.homeTeamId : game.awayTeamId;
    const state: GameStateValues = {
      ...rulebook.openingSetup.initialState,
      possessionTeamId: offense,
      period: 'Q1',
      down,
      yardsToDown: Math.min(random.int(1, 15), yardsToGoal),
      yardsToGoal,
      clockSecondsRemaining: random.int(1, 900),
      clockRunStopStatus: 'running',
    };
    const defense = offense === game.homeTeamId ? game.awayTeamId : game.homeTeamId;
    const onField = personnel.fill('normal', offense, defense, random);
    const context = actionContext({ state, onField, random, energy: id => personnel.energy(id) });
    const kind = yardsToGoal < 98 && random.chance(0.05) ? 'kneel' : random.chance(0.2) ? 'scramble' : 'run';
    const action =
      kind === 'kneel'
        ? generateKneel(context, state)
        : generateRush(context, state, { scramble: kind === 'scramble' });
    const form = baseForm(action.events.map(event => event.eventName));
    if (!branches.has(form)) undocumented.add(form);
    seen.set(form, (seen.get(form) ?? 0) + 1);
    assert.ok(action.elapsedClockSeconds >= 1 && action.elapsedClockSeconds <= state.clockSecondsRemaining);
    try {
      rulebook.adjudicatePlay({
        initialState: state,
        events: action.events,
        lastUsedPlayId: 10,
        startingPlayType: 'rush',
        elapsedClockSeconds: action.elapsedClockSeconds,
        driveContext: { lastDriveNumber: 3, active: { possessionTeamId: offense, lastPlayOrder: 2 } },
      });
    } catch (error) {
      assert.fail(`${form} at ${yardsToGoal} to go: ${(error as Error).message}`);
    }
    personnel.afterPlay(onField);
  }
  assert.deepEqual([...undocumented], [], 'undocumented branches');
  for (const form of [
    'snap → handoff → run → tackleInbounds',
    'snap → run → playerOutbounds',
    'snap → dropback → run → tackleInbounds',
    'snap → handoff → run → touchdown',
    'snap → kneel',
    'snap → handoff → run → fumble → fumbleRecovered → tackleInbounds',
    'snap → handoff → run → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds',
  ])
    assert.ok(seen.has(form), `never generated ${form}`);
});
