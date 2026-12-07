import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LeagueId } from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';

const data = loadSeasonData();
const settings = { leagueId: 'SIM1' as LeagueId, periodSeconds: 900 };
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
