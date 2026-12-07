# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 committed as `42c6120` (not pushed). P1 changes are uncommitted: `scripts/check-sources.ts`, `src/random.ts`, `src/game-simulation.ts`, `src/game-simulation/recorder.ts`, `test/random.test.ts`, `test/rulebook-game.test.ts`, and the ticket and spec updates.

## Progress
Tickets 01 (P0) and 02 (P1) resolved. Tickets 03 to 11 are ready-for-agent. Next unblocked is 03 (P2).

## Verification
`npm run check:fast` passed on the working tree with the P1 changes (419 tests, 296 passed, 123 DuckDB tests skipped, 0 failed). `node --test test/rulebook-game.test.ts` passed all 12, DuckDB included.

## Pending approvals
Commit of P1 not yet approved. Start of P2 not yet approved.

## Next action
On approval, commit P1 with ticket 02. Then start P2 on the operator's go.
