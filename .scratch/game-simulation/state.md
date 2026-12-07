# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 committed as `42c6120`, P1 as `8aa0a64` (neither pushed). P2 changes are uncommitted: `src/game-files.ts`, `src/game-simulation/` (game-loop, pre-game, placeholder, runoff, recorder changes), `src/game-simulation.ts`, `src/random.ts` (`gameSeed`), `scripts/simulate-game.ts`, `scripts/simulate-sweep.ts`, `scripts/calibration-report.ts`, `scripts/translated-games.ts`, `package.json`, `test/game-simulation.test.ts`, `test/game-files.test.ts`, `test/rulebook-game.test.ts`, and the `.scratch/game-simulation/` updates including `calibration/`.

## Progress
Tickets 01 to 03 (P0 to P2) resolved. Tickets 04 to 11 are ready-for-agent. Next unblocked is 04 (P3). The Player volume floor and 80% share are re-measured in P5 and P6.

## Verification
On the P2 working tree: `npm run check:fast` passed (424 tests, 301 passed, 123 DuckDB skipped, 0 failed). `node --test test/translated-games.test.ts` passed. `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures, a 10.2 ms median. The calibration baseline is in `calibration/p2.md` (52 gates failed, as expected).

## Pending approvals
Commit of P2 not yet approved. Start of P3 not yet approved.

## Next action
On approval, commit P2 with ticket 03. Then start P3 on the operator's go.
