// Print the first seeds that send a Scheduled Game to overtime, for the fixed-seed overtime test in
// test/game-simulation.test.ts. Rerun it when a simulation change ends that Game in regulation.
// Usage: npm run sim:ot-seed -- [scheduledGameId] [--count N] [--max N]   (defaults: gm0003, 3 seeds, seeds 1 to 200)
import { parseArgs } from 'node:util';
import type { LeagueId } from '../src/football-entities.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { count: { type: 'string', default: '3' }, max: { type: 'string', default: '200' } },
});
const scheduledGameId = positionals[0] ?? 'gm0003';
const data = loadSeasonData();
const scheduledGame = data.scheduledGames.find(game => game.scheduledGameId === scheduledGameId);
if (!scheduledGame) {
  console.error(`No Scheduled Game ${scheduledGameId}`);
  process.exit(1);
}
const found: number[] = [];
for (let seed = 1; seed <= Number(values.max) && found.length < Number(values.count); seed++) {
  const { records } = simulateGame({
    scheduledGame,
    players: data.players,
    seed,
    settings: { leagueId: 'SIM1' as LeagueId },
  });
  if (records.states.some(state => state.period === 'OT')) found.push(seed);
}
console.log(found.length ? `${scheduledGameId} reaches overtime with seeds ${found.join(', ')}` : 'No seed found');
