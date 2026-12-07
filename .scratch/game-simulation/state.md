# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`, baseline `dd4454f`. P0 changes are uncommitted: `GLOSSARY.md`, `docs/adr/0007-action-generator-and-rulebook-split.md`, and `.scratch/game-simulation/`.

## Progress
Ticket 01 (P0) resolved. Tickets 02 to 11 are ready-for-agent. Next unblocked is 02 (P1).

## Verification
`npm run check:fast` passed on the working tree with the P0 changes (291 passed, 123 DuckDB tests skipped, 0 failed).

## Pending approvals
Commit of P0 not yet approved. Start of P1 not yet approved.

## Next action
On approval, commit P0 with ticket 01. Then start P1 on the operator's go.
