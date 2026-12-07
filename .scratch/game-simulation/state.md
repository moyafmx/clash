# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6`, P3 `ef775f6`, P4 `c478abe`, P5 `0cb6e36`, P6 `8cc6910` (none pushed). P7 is uncommitted: `src/play-sheet.ts`, `src/play-sheet/`, `src/game-simulation/game-loop.ts`, `src/action-generator.ts` (exports `makeChance`), deleted `src/game-simulation/placeholder.ts`, `test/play-sheet.test.ts`, and the `.scratch/game-simulation/` updates.

## Progress
Tickets 01 to 08 (P0 to P7) resolved. Next unblocked is 09 (P8). Ticket 12 (Depth Chart review) is open for the operator. P8 now also owns the Season-volume calibration (Plays per Game 93 against 123), the 30 to 39 yard field goal band, the Player floor re-measure, kneels, and onside kicks.

## Verification
On the P7 working tree: `npm run check:fast` passed (442 tests, 319 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures.

## Pending approvals
Commit of P7 not yet approved. Start of P8 not yet approved.

## Next action
On approval, commit P7 with ticket 08. Then start P8 on the operator's go.
