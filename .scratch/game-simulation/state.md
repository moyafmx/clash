# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6`, P3 `ef775f6` (none pushed). P4 is uncommitted: `src/action-generator.ts`, `src/action-generator/`, `src/game-simulation/placeholder.ts`, `scripts/calibration-report.ts`, `test/action-generator.test.ts`, `docs/design/PLAY-TYPES.md` 0.77, and the `.scratch/game-simulation/` updates, including ticket 12 (Depth Chart review, ready-for-human).

## Progress
Tickets 01 to 05 (P0 to P4) resolved. Next unblocked is 06 (P5). Ticket 12 is an operator review of derived Depth Charts, not a blocker. Season-total rushing gates moved to P7.

## Verification
On the P4 working tree: `npm run check:fast` passed (430 tests, 307 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures. Single-threaded, 6.1 ms per Game against 4.8 at P3.

## Pending approvals
Commit of P4 not yet approved. Start of P5 not yet approved.

## Next action
On approval, commit P4 with ticket 05. Then start P5 on the operator's go.
