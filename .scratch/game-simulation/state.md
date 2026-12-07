# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6`, P3 `ef775f6`, P4 `c478abe`, P5 `0cb6e36`, P6 `8cc6910`, P7 `8f8df11`, P8 `b9d4eaf` (none pushed). P9 is committed with this checkpoint: `src/action-generator/fouls.ts`, `src/play-sheet/penalty-choice.ts`, `src/play-sheet.ts`, `src/game-simulation/recorder.ts` (preview), `src/game-simulation/game-loop.ts`, `test/action-generator.test.ts`, and the `.scratch/game-simulation/` updates.

## Progress
Tickets 01 to 10 resolved. Next unblocked is 11 (P10), which now also owns onside kicks (+30%) and the Player gates (ticket 12). Ticket 12 (Depth Chart review) is open for the operator, as is the Game validation check that rejects a Penalty Play replaying a conversion after a Clock Play.

## Verification
On the P9 working tree: `npm run check:fast` passed (451 tests, 328 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures.

## Pending approvals
None. The operator approved committing P9 and starting P10.

## Next action
Build P10 (ticket 11).
