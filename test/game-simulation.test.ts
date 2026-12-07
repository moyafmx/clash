import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KNEEL_SECONDS } from '../src/action-generator.ts';
import type { LeagueId } from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { runBetweenPlays, runsBetweenPlays } from '../src/game-simulation/runoff.ts';
import { type GameRecorder, loadSeasonData, prepareGame, simulateGame } from '../src/game-simulation.ts';
import { createRandom } from '../src/random.ts';
import type { GameStateValues } from '../src/rulebook/types.ts';
import { createRulebook } from '../src/rulebook.ts';

const data = loadSeasonData();
const settings = { leagueId: 'SIM1' as LeagueId };
const simulate = (scheduledGameId: string, seed: number) => {
  const scheduledGame = data.scheduledGames.find(game => game.scheduledGameId === scheduledGameId);
  assert.ok(scheduledGame);
  return simulateGame({ scheduledGame, players: data.players, seed, settings });
};

test('a seeded Game runs from the opening Kickoff to End of Game and passes complete-Game validation', () => {
  const { records, stats } = simulate('gm0001', 1);
  assert.equal(records.plays[0]?.playType, 'kickoff');
  assert.equal(records.events?.at(-1)?.eventName, 'endOfGame');
  assert.equal(records.states.at(-1)?.playId, 999);
  checkGameRecords(records);
  const final = records.states.at(-1);
  const points = new Map(stats.teams.map(team => [team.teamId, team.points]));
  assert.deepEqual(
    [points.get(records.game.homeTeamId), points.get(records.game.awayTeamId)],
    [final?.homeScore, final?.awayScore],
  );
  assert.ok(
    records.states.every(state => state.period !== 'OT'),
    'seed 1 ends in regulation',
  );
  assert.equal(
    stats.teams.reduce((sum, team) => sum + team.timeOfPossession, 0),
    3600,
    'possession accounts for all four Periods',
  );
});

test('the same seed reproduces the Game and another seed changes it', () => {
  assert.deepEqual(simulate('gm0001', 7).records, simulate('gm0001', 7).records);
  assert.notDeepEqual(simulate('gm0001', 7).records.plays, simulate('gm0001', 8).records.plays);
  assert.notDeepEqual(simulate('gm0001', 7).records.plays, simulate('gm0002', 7).records.plays);
});

test('a Game tied after regulation plays overtime to its end', () => {
  const tied = [...Array(30).keys()]
    .map(seed => simulate('gm0003', seed + 1).records)
    .find(records => records.states.some(state => state.period === 'OT'));
  assert.ok(tied, 'one of 30 seeds reaches overtime');
  assert.equal(tied.events?.at(-1)?.eventName, 'endOfGame');
  checkGameRecords(tied);
});

/** A Game Recorder stand-in whose last Play ended with `ending`, recording the runoff it is charged. */
function afterEnding(ending: string, state: Partial<GameStateValues>) {
  const charged: number[] = [];
  const recorder = {
    next: { ...createRulebook({ game: kneelGame, toss: () => 'home' }).openingSetup.initialState, ...state },
    events: [{ eventName: ending }],
    runClock: (seconds: number) => charged.push(seconds),
    warn: () => charged.push(-1),
    expirePeriod: () => charged.push(-2),
  } as unknown as GameRecorder;
  return { recorder, charged };
}

const kneelGame = prepareGame(data.scheduledGames[0] ?? assert.fail('no Scheduled Game'), {
  leagueId: 'SIM1' as LeagueId,
  players: data.players,
}).game;
const lateInHalf = {
  period: 'Q2',
  clockSecondsRemaining: 110,
  clockRunStopStatus: 'running',
  down: 2,
  yardsToGoal: 40,
} as const;

test('a kneel keeps the Clock running and charges the same play-clock runoff in both modes, never a hurry-up', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const runoffs = (['stopWhenOutbounds', 'nfl'] as const).map(clock => {
      const { recorder, charged } = afterEnding('kneel', lateInHalf);
      assert.equal(runsBetweenPlays(recorder, clock), true);
      runBetweenPlays(recorder, createRandom(seed), clock);
      return charged;
    });
    assert.deepEqual(runoffs[0], runoffs[1]);
    const [seconds] = runoffs[0] ?? [];
    assert.ok(seconds !== undefined && seconds >= KNEEL_SECONDS.untilSnap[0] && seconds <= KNEEL_SECONDS.untilSnap[1]);
  }
  // The same spot after a run draws the hurry-up.
  const { recorder, charged } = afterEnding('tackleInbounds', lateInHalf);
  runBetweenPlays(recorder, createRandom(1), 'nfl');
  assert.ok((charged[0] ?? 0) <= 13, `hurry-up runoff ${charged[0]}`);
});

test('a leader that starts kneeling in Q4 keeps the ball to the end of the Game in both modes', () => {
  let kneelOuts = 0;
  for (const clockBetweenPlays of ['stopWhenOutbounds', 'nfl'] as const)
    for (const scheduled of data.scheduledGames.slice(0, 48)) {
      const { records } = simulateGame({
        scheduledGame: scheduled,
        players: data.players,
        seed: 1,
        settings: { leagueId: 'SIM1' as LeagueId, clockBetweenPlays },
      });
      const first = records.events.find(event => event.eventName === 'kneel');
      if (!first) continue;
      const kneelPlay = records.plays.find(play => play.playId === first.playId);
      const period = records.states.find(state => state.playId === first.playId)?.period;
      if (period !== 'Q4' || !kneelPlay) continue;
      kneelOuts++;
      const later = records.plays.filter(play => play.playId > first.playId && play.playType !== 'clock');
      assert.ok(
        later.every(play => play.possessionTeamId === kneelPlay.possessionTeamId),
        `${scheduled.scheduledGameId} (${clockBetweenPlays}) gave the ball back after kneeling`,
      );
      assert.equal(records.events.at(-1)?.eventName, 'endOfGame');
    }
  assert.ok(kneelOuts >= 10, `kneel-outs ${kneelOuts}`);
});
