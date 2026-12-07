# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6`, P3 `ef775f6`, P4 `c478abe`, P5 `0cb6e36`, P6 `8cc6910`, P7 `8f8df11` (none pushed). P8 is uncommitted: `src/play-sheet/timeout.ts`, `src/play-sheet.ts`, `src/game-simulation/runoff.ts`, `src/game-simulation/game-loop.ts`, `scripts/calibration-report.ts` (floors), `test/play-sheet.test.ts`, and the `.scratch/game-simulation/` updates.

## Progress
Tickets 01 to 09 (P0 to P8) resolved. Next unblocked is 10 (P9). Ticket 12 (Depth Chart review) is open for the operator. P9 now also owns onside kicks and the Player gates that fail on Depth Chart differences.

## Verification
On the P8 working tree: `npm run check:fast` passed (449 tests, 326 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures.

## Pending approvals
Commit of P8 not yet approved. Start of P9 not yet approved.

## Next action
On approval, commit P8 with ticket 09. Then start P9 on the operator's go.
