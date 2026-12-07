# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6`, P3 `ef775f6`, P4 `c478abe` (none pushed). P5 is uncommitted: `src/action-generator/pass.ts`, `src/action-generator/fumble.ts`, `src/action-generator.ts`, `src/game-simulation/placeholder.ts`, `scripts/calibration-report.ts`, `test/action-generator.test.ts`, and the `.scratch/game-simulation/` updates.

## Progress
Tickets 01 to 06 (P0 to P5) resolved. Next unblocked is 07 (P6). Ticket 12 (Depth Chart review, ready-for-human) now explains most Player-gate misses. Player floors are set; K floors come in P6.

## Verification
On the P5 working tree: `npm run check:fast` passed (430 tests, 307 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures. Single-threaded, 7.2 ms per Game against 5.9 at P4.

## Pending approvals
Commit of P5 not yet approved. Start of P6 not yet approved.

## Next action
On approval, commit P5 with ticket 06. Then start P6 on the operator's go.
