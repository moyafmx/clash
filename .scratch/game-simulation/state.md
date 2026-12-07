# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120`, P1 `8aa0a64`, P2 `dc216e6`, P3 `ef775f6`, P4 `c478abe`, P5 `0cb6e36` (none pushed). P6 is uncommitted: `src/action-generator/{kickoff,punt,field-goal,conversion,ball,fumble}.ts`, `src/action-generator.ts`, `src/game-simulation/placeholder.ts`, `scripts/calibration-report.ts`, `test/action-generator.test.ts`, and the `.scratch/game-simulation/` updates.

## Progress
Tickets 01 to 07 (P0 to P6) resolved. Next unblocked is 08 (P7). Ticket 12 (Depth Chart review) is open for the operator. Open calibration items: scrimmage Plays per Game (91 against 123), the 30 to 39 yard field goal band, and re-measuring the Player floors.

## Verification
On the P6 working tree: `npm run check:fast` passed (430 tests, 307 passed, 123 DuckDB skipped, 0 failed). `npm run sim:sweep -- --seeds 10` gave 2720 Games, 0 failures.

## Pending approvals
Commit of P6 not yet approved. Start of P7 not yet approved.

## Next action
On approval, commit P6 with ticket 07. Then start P7 on the operator's go.
