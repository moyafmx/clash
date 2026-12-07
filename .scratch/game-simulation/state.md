# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6` (none pushed). P3 is uncommitted: `src/personnel.ts`, `src/personnel/`, `src/game-simulation/{placeholder,game-loop}.ts`, `test/personnel.test.ts`, `GLOSSARY.md` 0.30, and the `.scratch/game-simulation/` updates.

## Progress
Tickets 01 to 04 (P0 to P3) resolved. Next unblocked is 05 (P4). The Player volume floor and 80% share are re-measured in P5 and P6.

## Verification
On the P3 working tree: `npm run check:fast` passed (429 tests, 306 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures. Single-threaded, 4.8 ms per Game against 3.0 at P2.

## Pending approvals
Commit of P3 not yet approved. Start of P4 not yet approved.

## Next action
On approval, commit P3 with ticket 04. Then start P4 on the operator's go.
