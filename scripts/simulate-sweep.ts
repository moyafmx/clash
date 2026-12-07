// Simulate every Scheduled Game for seeds 1..N, one worker thread per seed, and report failures and timing.
// Every simulated Game passes checkGameRecords inside calculateGameStats, so a failure is any thrown error.
// Usage: npm run sim:sweep -- [--seeds N]
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { LeagueId } from '../src/football-entities.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';

interface SeedReport {
  seed: number;
  games: number;
  failures: { scheduledGameId: string; message: string }[];
  milliseconds: number[];
  maxPlayId: number;
  overtimeGames: number;
}

function runSeed(seed: number): SeedReport {
  const data = loadSeasonData();
  const report: SeedReport = { seed, games: 0, failures: [], milliseconds: [], maxPlayId: 0, overtimeGames: 0 };
  for (const scheduledGame of data.scheduledGames) {
    report.games++;
    const start = performance.now();
    try {
      const { records } = simulateGame({
        scheduledGame,
        players: data.players,
        seed,
        settings: { leagueId: 'SIM1' as LeagueId, periodSeconds: 900 },
      });
      report.milliseconds.push(performance.now() - start);
      report.maxPlayId = Math.max(report.maxPlayId, ...records.plays.map(play => play.playId));
      if (records.states.some(state => state.period === 'OT')) report.overtimeGames++;
    } catch (error) {
      report.failures.push({ scheduledGameId: scheduledGame.scheduledGameId, message: (error as Error).message });
    }
  }
  return report;
}

if (!isMainThread) {
  parentPort?.postMessage(runSeed(workerData as number));
} else {
  const { values } = parseArgs({ options: { seeds: { type: 'string', default: '10' } } });
  const seeds = Array.from({ length: Number(values.seeds) }, (_, index) => index + 1);
  const started = performance.now();
  const reports: SeedReport[] = [];
  const queue = [...seeds];
  await Promise.all(
    Array.from({ length: Math.min(availableParallelism(), seeds.length) }, async () => {
      for (let seed = queue.shift(); seed !== undefined; seed = queue.shift()) {
        const worker = new Worker(new URL(import.meta.url), { workerData: seed });
        reports.push(
          await new Promise<SeedReport>((resolve, reject) => {
            worker.once('message', resolve);
            worker.once('error', reject);
          }),
        );
        await worker.terminate();
      }
    }),
  );
  reports.sort((a, b) => a.seed - b.seed);
  const failures = reports.flatMap(report => report.failures.map(failure => ({ seed: report.seed, ...failure })));
  const times = reports.flatMap(report => report.milliseconds).sort((a, b) => a - b);
  const games = reports.reduce((sum, report) => sum + report.games, 0);
  for (const failure of failures.slice(0, 20))
    console.log(`seed ${failure.seed} ${failure.scheduledGameId}: ${failure.message}`);
  console.log(`${games} Games, ${failures.length} failures`);
  console.log(
    `median ${times[Math.floor(times.length / 2)]?.toFixed(1)} ms per Game, p95 ${times[Math.floor(times.length * 0.95)]?.toFixed(1)} ms, ` +
      `max Play ID ${Math.max(...reports.map(report => report.maxPlayId))}, ` +
      `${reports.reduce((sum, report) => sum + report.overtimeGames, 0)} overtime Games, ` +
      `${((performance.now() - started) / 1000).toFixed(1)} s wall`,
  );
  if (failures.length) process.exitCode = 1;
}
