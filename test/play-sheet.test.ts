import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LeagueId, Play } from '../src/football-entities.ts';
import { loadSeasonData, prepareGame } from '../src/game-simulation.ts';
import { preparePersonnel } from '../src/personnel.ts';
import { type Choice, chooseNextPlay, playSheetTeams, timeoutCaller } from '../src/play-sheet.ts';
import { createRandom } from '../src/random.ts';
import { opposingTeamOf } from '../src/rulebook/shared.ts';
import type { GameStateValues } from '../src/rulebook/types.ts';
import { createRulebook } from '../src/rulebook.ts';

const data = loadSeasonData();
const scheduledGame = data.scheduledGames[0];
assert.ok(scheduledGame);
const { game, rosters } = prepareGame(scheduledGame, { leagueId: 'SIM1' as LeagueId, players: data.players });
const { personnel, ratings } = preparePersonnel({ homeTeamId: game.homeTeamId, rosters, receiverRestShare: 0.25 });
const teams = playSheetTeams(personnel, ratings);
const opening = createRulebook({ game, toss: () => 'home' }).openingSetup.initialState;
const offense = game.homeTeamId;

const SCRIMMAGE = new Set<Play['playType']>(['rush', 'pass', 'punt', 'fieldGoal']);
const FREE_KICK = new Set<Play['playType']>(['kickoff', 'onsideKick']);
const CONVERSION = new Set<Play['playType']>(['extraPoint', 'twoPointConversion']);

/** A Game State for the home Team, which leads by `lead` (negative when behind). */
function state(values: Partial<GameStateValues> & { lead?: number }): GameStateValues {
  const { lead = 0, ...rest } = values;
  return {
    ...opening,
    possessionTeamId: offense,
    homeScore: 14 + Math.max(lead, 0),
    awayScore: 14 + Math.max(-lead, 0),
    homeTimeouts: 3,
    awayTimeouts: 3,
    period: 'Q2',
    clockSecondsRemaining: 600,
    clockRunStopStatus: 'running',
    down: 1,
    yardsToDown: 10,
    yardsToGoal: 60,
    ...rest,
  };
}

/** How often each choice comes up over 2,000 seeded decisions. */
function choices(
  at: GameStateValues,
  options: { allowed?: ReadonlySet<Play['playType']>; firstOvertimePossession?: boolean } = {},
): Map<Choice, number> {
  const random = createRandom(11);
  const counts = new Map<Choice, number>();
  for (let draw = 0; draw < 2000; draw++) {
    const choice = chooseNextPlay({
      allowedPlayTypes: options.allowed ?? SCRIMMAGE,
      startingState: () => at,
      teams,
      firstOvertimePossession: options.firstOvertimePossession ?? false,
      random,
    });
    counts.set(choice, (counts.get(choice) ?? 0) + 1);
  }
  return new Map([...counts].map(([choice, count]) => [choice, count / 2000]));
}
const share = (counts: Map<Choice, number>, ...of: Choice[]) => of.reduce((sum, c) => sum + (counts.get(c) ?? 0), 0);

test('4th and 1 at the opponent 30 goes for it about nine times in ten, else kicks the makeable field goal', () => {
  const counts = choices(state({ down: 4, yardsToDown: 1, yardsToGoal: 30 }));
  assert.ok(Math.abs(share(counts, 'run', 'pass') - 0.9) < 0.03, `went for it ${share(counts, 'run', 'pass')}`);
  assert.ok(Math.abs(share(counts, 'fieldGoal') - 0.1) < 0.03);
});

test('a tied regulation 4th and 1 can go for it; tied in overtime after the first possession, it kicks', () => {
  const tiedQ3 = choices(state({ period: 'Q3', down: 4, yardsToDown: 1, yardsToGoal: 30 }));
  assert.ok(share(tiedQ3, 'run', 'pass') > 0.7, `regulation went for it ${share(tiedQ3, 'run', 'pass')}`);
  const tiedOvertime = choices(state({ period: 'OT', down: 4, yardsToDown: 1, yardsToGoal: 30 }));
  assert.equal(share(tiedOvertime, 'fieldGoal'), 1);
});

test('4th and long deep in its own end punts', () => {
  assert.equal(share(choices(state({ down: 4, yardsToDown: 9, yardsToGoal: 75 })), 'punt'), 1);
});

test('a leader kneels out the Clock at 1:30 in Q4 when the opponent has no timeouts', () => {
  const counts = choices(state({ period: 'Q4', lead: 7, clockSecondsRemaining: 90, awayTimeouts: 0, yardsToGoal: 70 }));
  assert.equal(share(counts, 'kneel'), 1);
});

test('with timeouts left to stop it, the same leader keeps playing', () => {
  const counts = choices(
    state({ period: 'Q4', lead: 7, clockSecondsRemaining: 150, awayTimeouts: 3, yardsToGoal: 70 }),
  );
  assert.equal(share(counts, 'kneel'), 0);
});

test('with seconds left in the half, a field goal from the opponent 20 on any down', () => {
  assert.equal(share(choices(state({ clockSecondsRemaining: 5, yardsToGoal: 20 })), 'fieldGoal'), 1);
});

test('down 10 late in the 4th quarter, the offense passes almost every snap and never punts on 4th down', () => {
  const late = state({ period: 'Q4', lead: -10, clockSecondsRemaining: 90, yardsToGoal: 60 });
  assert.ok(share(choices(late), 'pass') > 0.97);
  assert.equal(share(choices({ ...late, down: 4, yardsToDown: 8 }), 'punt'), 0);
});

test('near the goal line the offense runs more', () => {
  const far = share(choices(state({ yardsToGoal: 40 })), 'pass');
  const near = share(choices(state({ yardsToGoal: 1, yardsToDown: 1 })), 'pass');
  assert.ok(far > 0.48 && far < 0.7, `pass share ${far}`);
  assert.ok(near < far / 2, `goal-line pass share ${near}`);
});

test('down 7 with 1:30 left the kicking Team always kicks onside; never after a safety', () => {
  const kickoff = { down: null, yardsToDown: null, clockRunStopStatus: 'stopped' as const, period: 'Q4' as const };
  // The receiving Team has possession on a Kickoff, so the kicking Team (home) trails when the away Team leads.
  const trailingKick = state({
    ...kickoff,
    possessionTeamId: game.awayTeamId,
    lead: -7,
    clockSecondsRemaining: 90,
    yardsToGoal: 35,
  });
  assert.equal(share(choices(trailingKick, { allowed: FREE_KICK }), 'onsideKick'), 1);
  const afterSafety = { ...trailingKick, yardsToGoal: 20 };
  assert.equal(share(choices(afterSafety, { allowed: FREE_KICK }), 'onsideKick'), 0);
});

test('the two-point chart goes for two down 2 or up 1 in the 4th quarter and kicks when up 2', () => {
  const after = {
    down: null,
    yardsToDown: null,
    clockRunStopStatus: 'stopped' as const,
    period: 'Q4' as const,
    yardsToGoal: 15,
  };
  assert.equal(share(choices(state({ ...after, lead: -2 }), { allowed: CONVERSION }), 'twoPointConversion'), 1);
  assert.equal(share(choices(state({ ...after, lead: 1 }), { allowed: CONVERSION }), 'twoPointConversion'), 1);
  assert.equal(share(choices(state({ ...after, lead: 2 }), { allowed: CONVERSION }), 'twoPointConversion'), 0);
});

test('the Play Sheet only selects allowed Play Types: with no punt or field goal allowed it still snaps', () => {
  const counts = choices(state({ down: 4, yardsToDown: 9, yardsToGoal: 75 }), { allowed: new Set(['rush', 'pass']) });
  assert.equal(share(counts, 'run', 'pass'), 1);
});

/** Who calls a timeout after a Play over 2,000 seeded decisions, as shares by Team (or none). */
function callers(at: GameStateValues, options: { reachedWarning?: boolean; clockRuns?: boolean } = {}) {
  const random = createRandom(5);
  const counts = { offense: 0, defense: 0, none: 0 };
  for (let draw = 0; draw < 2000; draw++) {
    const team = timeoutCaller({
      state: at,
      eligible: new Set([game.homeTeamId, game.awayTeamId]),
      reachedWarning: options.reachedWarning ?? false,
      clockRuns: options.clockRuns ?? at.clockRunStopStatus === 'running',
      random,
    });
    counts[team === undefined ? 'none' : team === at.possessionTeamId ? 'offense' : 'defense']++;
  }
  return { offense: counts.offense / 2000, defense: counts.defense / 2000, none: counts.none / 2000 };
}

test('a trailing offense at 1:20 in Q4 stops the running Clock with a timeout', () => {
  assert.ok(callers(state({ period: 'Q4', lead: -4, clockSecondsRemaining: 80 })).offense > 0.98);
});

test('a defense trailing at 2:10 in Q4 stops the running Clock with a timeout', () => {
  assert.ok(callers(state({ period: 'Q4', lead: 4, clockSecondsRemaining: 130 })).defense > 0.98);
});

test('the Two-Minute Warning is never followed by a charged timeout', () => {
  const late = state({ period: 'Q4', lead: 4, clockSecondsRemaining: 120 });
  assert.equal(callers(late, { reachedWarning: true }).none, 1);
});

test('after an out-of-bounds ending stops the Clock only the rare random timeout remains', () => {
  const stopped = state({ period: 'Q4', lead: 4, clockSecondsRemaining: 100 });
  assert.ok(callers(stopped, { clockRuns: false }).none > 0.97);
});

test('in a blowout and early in a half, timeouts are rare', () => {
  assert.ok(callers(state({ period: 'Q4', lead: 28, clockSecondsRemaining: 100 })).none > 0.97);
  assert.ok(callers(state({ period: 'Q3', clockSecondsRemaining: 60 })).none > 0.97);
});

test('after a kneel the leading offense leaves the clock running for the defense to stop', () => {
  const at = state({ period: 'Q4', lead: 4, clockSecondsRemaining: 75 });
  const defense = opposingTeamOf(at, at.possessionTeamId);
  const input = {
    state: at,
    afterKneel: true,
    reachedWarning: false,
    clockRuns: true,
    random: { ...createRandom(1), next: () => 0 },
  };
  assert.equal(timeoutCaller({ ...input, eligible: new Set([at.possessionTeamId]) }), undefined);
  assert.equal(timeoutCaller({ ...input, eligible: new Set([at.possessionTeamId, defense]) }), defense);
});
