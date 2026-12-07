# Run whole Games and build the levers (P2)

Status: resolved
Blocked by: 02

Spec: [game simulation plan](../spec.md), section "Run whole Games and build the levers (P2)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done.

- `simulateGame` (`src/game-simulation/game-loop.ts`) runs a Scheduled Game from the seeded toss to End of Game, overtime included, then calls `calculateGameStats`, which validates with `checkGameRecords` first. Pre-game (`pre-game.ts`) loads `data/` and the two Team Rosters. Runoff (`runoff.ts`) takes 37 to 62 seconds off a running Clock, records the Two-Minute Warning or Period end through the Rulebook when the runoff reaches them, and otherwise edits the next state. The placeholder (`placeholder.ts`) kicks touchbacks, makes every extra point, and runs the ball with real healthy Players.
- `src/game-files.ts` adds `readGameFile` (moved from `scripts/translated-games.ts`, which now uses it), `writeGameFile`, `listGameFiles`, and `gameFileRecords`.
- Changes beyond the spec:
  - Each Game's draws come from `gameSeed(seed, scheduledGameId)`. Without it, every Game with the same seed played identically. A Game therefore plays the same alone or inside a Season with the same seed.
  - `GameRecorder` now keeps the latest Rulebook result of any kind, including warnings and Period ends, and exposes `allowedPlayTypes` and `startingState(type)`. All 12 whole-game tests still pass.
  - The placeholder's extra point holder is the punter, or a QB when the punter is injured (New England's is).
  - `sim:calibrate -- --baseline-seed M` compares two simulated Seasons, which measures seed-to-seed spread.
- Volume floor and 80% share not yet set from data. The placeholder produces no passing, receiving, or field goal metrics, so two seeds can only be compared on rushing and extra points. On those, seed 1 against seed 2 passes every gate (`calibration/p2-seed-spread.md`). Rushing touchdowns and extra points pass at 81%, close to the line. Re-measure the floors and the share in P5 and P6 with the same command.

Evidence:
- `npm run sim:game -- gm0001 --seed 1` prints `TB 28 at CIN 7 (Q4, 100 Plays, seed 1)` and both Teams' box score lines.
- `npm run sim:sweep -- --seeds 10` prints `2720 Games, 0 failures` and `median 10.2 ms per Game, p95 21.2 ms, max Play ID 119, 751 overtime Games, 3.9 s wall`. An earlier run on the same code measured a 6.0 ms median and 2.3 s wall. The difference was not investigated and may be machine load. Both are far under the 50 ms budget.
- `calibration/p2.md` is the legacy baseline, with 52 gates failed as expected for a run-only placeholder.
- `test/game-simulation.test.ts` (3 tests) and `test/game-files.test.ts` (2 tests) pass. The DuckDB test `test/translated-games.test.ts` passes on the moved reader. `npm run check:fast` passed: 424 tests, 301 passed, 123 DuckDB tests skipped, 0 failed.
