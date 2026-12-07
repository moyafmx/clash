// Simulate one Scheduled Game and print its score and box score lines.
// Usage: npm run sim:game -- <scheduledGameId> [--seed N] [--league ID] [--out DIR]
import { parseArgs } from 'node:util';
import type { LeagueId } from '../src/football-entities.ts';
import { writeGameFile } from '../src/game-files.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: 'string', default: '1' },
    league: { type: 'string', default: 'SIM1' },
    out: { type: 'string' },
  },
});
const [scheduledGameId] = positionals;
const data = loadSeasonData();
const scheduledGame = data.scheduledGames.find(game => game.scheduledGameId === scheduledGameId);
if (!scheduledGame) {
  console.error(`Unknown Scheduled Game ${scheduledGameId ?? '(none)'}; expected an ID such as gm0001`);
  process.exit(1);
}
const seed = Number(values.seed);
const { records, stats } = simulateGame({
  scheduledGame,
  players: data.players,
  seed,
  settings: { leagueId: values.league as LeagueId, periodSeconds: 900 },
});
const final = records.states.at(-1);
console.log(
  `${scheduledGame.awayTeamId} ${final?.awayScore} at ${scheduledGame.homeTeamId} ${final?.homeScore}` +
    ` (${final?.period}, ${records.plays.length} Plays, seed ${seed})`,
);
console.table(
  stats.teams.map(team => ({
    team: team.teamId,
    points: team.points,
    totalYards: team.totalYards,
    passYards: team.passYards,
    rushAttempts: team.rushAttempts,
    rushYards: team.rushYards,
    firstDowns: team.firstDowns,
    turnovers: team.turnovers,
    timeOfPossession: team.timeOfPossession,
  })),
);
if (values.out) {
  const file = writeGameFile(
    values.out,
    { game: records.game, plays: records.plays, events: records.events ?? [], gameStates: records.states },
    { source: `simulated, seed ${seed}` },
  );
  console.log(`wrote ${file}`);
}
