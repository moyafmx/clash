# Clash performance

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 1.1 | Draft | 2026/12/16 |

How fast Clash simulates and stores Games, the budget it must stay within, and how to measure a change. The baselines below were measured on commit `af2710e`.

## Budget

- **50 ms median per Game, single-threaded**, including its Game Stats. Set by the Game Simulation spec (`.scratch/done/game-simulation/spec.md`).
- **Explain a doubling.** A change that more than doubles the median per Game must explain why in its ticket.
- **Row granularity matters.** Adding a record per Player per Play multiplies storage and load time. Measure before adding one.

The simulation is well inside the budget. The database load, not the simulation, dominates an end-to-end Season.

## Baselines

Measured 2026-12-15 on a laptop with an Intel Core Ultra 7 155H (22 logical CPUs, mixed performance and efficiency cores), 30 GB RAM and Node v24.21.0. Seed 1, League DEFAULT, 272 Games unless noted. Each range spans repeated runs.

| What | Command | Result |
| --- | --- | --- |
| Season simulation, in memory, Game Stats included | `simulateSeason` (see [Measure](#measure)) | Fastest run 4.1 s; medians of five runs 4.2–7.5 s. Heap 158 MB, peak RSS 358 MB. |
| Per Game, one worker | `npm run sim:sweep -- --seeds 1` | Median 27–33 ms, p95 34–50 ms; 7.5–9.6 s wall |
| Ten Seasons, one worker each | `npm run sim:sweep -- --seeds 10` | 2,720 Games, 0 failures; 14.5–40.8 s wall |
| Simulate, write Game Files and store a Season | `npm run sim:season -- --league DEFAULT --seed 1` | 32.7–40.9 s; peak RSS 4.0–4.5 GB |
| Simulate a Season and write its Season Export | `npm run sim:export -- --league SIM1 --seed 1` | 5.9–6.0 s wall; peak RSS 481–508 MB; 22.2 MB file. Measured 2026-12-16 on commit `879510d`. |
| Rebuild the database with DEFAULT's Games | `npm run db:rebuild` | 25–26 s; peak RSS 3.8–3.9 GB. Without Game Files, 0.4 s. |
| Validate the database | `npm run db:validate` | 16.5–17.4 s; peak RSS 1.6 GB |
| Fast test tier | `npm run check:fast` | 11.8–28.8 s wall |
| Full test tier | `npm run check` | Not measured |

What the numbers show:

- **Simulation is cheap.** A Season simulates in about 4–7.5 s, or 15–28 ms per Game. Storing it takes another 28–35 s, while writing it as a Season Export takes under 2 s more and needs no database.
- **The database load holds the memory.** An in-memory Season peaks at 358 MB, but storing it peaks near 4 GB. The extra 3.6 GB comes from the DuckDB load path: Game rows, the stats SQL, Rank Metrics and the stored-database check. This cause is inferred from the difference, not profiled.
- **The sweep inflates per-Game times.** `sim:sweep` runs one worker thread per seed. With ten seeds, the workers compete, and per-Game medians of 38–130 ms reflect contention, not the simulation. Use one seed for timing and many seeds for finding failures.

## Measure

Time a Season in memory, without writing files or touching DuckDB. From the repo root:

```sh
node --input-type=module <<'JS'
import { loadSeasonData, simulateSeason } from './src/game-simulation.ts'
const data = loadSeasonData()
const times = []
for (let i = 0; i < 5; i++) {
  const start = performance.now()
  simulateSeason({ data, seed: 1, settings: { leagueId: 'DEFAULT' } })
  times.push((performance.now() - start) / 1000)
}
times.sort((a, b) => a - b)
console.log('median', times[2].toFixed(2), 's; all', times.map(t => t.toFixed(2)).join(' '))
JS
```

`sim:season` and `db:rebuild` replace data in `local-only/nonstop.duckdb` and `data/leagues/DEFAULT/`. To time them without touching that data, use a throwaway worktree:

```sh
git worktree add --detach /tmp/clash-perf HEAD
cd /tmp/clash-perf && ln -s "$OLDPWD/node_modules" node_modules && mkdir local-only
npm run db:rebuild    # an empty database
npm run sim:season -- --league DEFAULT --seed 1
npm run db:rebuild    # now reloads the Game Files just written
npm run db:validate
cd - && git worktree remove --force /tmp/clash-perf
```

Prefix a command with `/usr/bin/time -f "%e s, %M KB"` for wall time and peak memory.

### Noise

The same command on this machine varies by up to 2x between runs. Pinning to one performance core with `taskset` did not remove it. So:

- Compare before and after in alternating runs (before, after, before, after), at least five of each, in one sitting.
- Compare medians, and the fastest runs as a check.
- Report the machine, Node version, the load average (`uptime`) and every run, not one number.
- A difference smaller than the spread between runs is not a result.

For a refactor that must not change behavior, timing is not the check: compare re-simulated Game Files byte for byte against a baseline built from HEAD.

## History

| Date | Measurement | Notes |
| --- | --- | --- |
| Game Simulation phases P2–P5 | 3.0, 4.8, 6.1 and 7.2 ms median per Game | Single-threaded, from the Game Simulation spec, as each phase added Play Types. |
| P6 (kicks) | 12.9 ms median per Game | Measured on a loaded machine. |
| 2026-12-11 | `sim:season` stored DEFAULT in 44.7 s; `db:validate` 20 s | After adding Snap Counts (`.scratch/done/player-snaps/spec.md`). |
| 2026-12-15 | In-memory Season about 10% faster | Two speedups, including Players on Field updating energy for only the 22 Players on Field. |
| 2026-12-15 | Baselines above | Commit `af2710e`. |
| 2026-12-16 | `sim:export` wrote SIM1 in 5.9–6.0 s wall, peak RSS 481–508 MB, 22.2 MB file | Three runs, load average 0.4, commit `879510d` (`.scratch/done/season-export/spec.md`). |
| 2026-12-16 | `sim:season` stored DEFAULT in 34.6 s; `db:validate` 17.9 s | After adding Sideline Stats (`.scratch/done/sideline-stats/spec.md`); one run, within the baselines above. |

Older figures used the tools of their time and may not be directly comparable with the baselines above.

## Appendix: Revision History

| Version | Date | Summary of Changes |
| --- | --- | --- |
| 1.1 | 2026/12/16 | Add the `sim:export` timing. |
| 1.0 | 2026/12/15 | Record the per-Game budget, fresh baselines, how to measure, and earlier measurements. |
