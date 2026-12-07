# Game simulation checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120` to P9 `e8aca68` committed (none pushed). P10 is uncommitted: `src/game-simulation/season.ts`, `scripts/simulate-season.ts`, `src/league-games.ts` (loader moved in), `scripts/translated-games.ts`, `scripts/rebuild-db.ts`, `src/game-simulation/{game-loop,pre-game}.ts`, `src/game-simulation.ts`, `package.json`, `test/season.test.ts`, `test/translated-games.test.ts`, `test/play-types-storage.test.ts`, and the `.scratch/game-simulation/` updates. The local database holds DEFAULT and SIM1 (seed 1).

## Progress
Tickets 01 to 10 resolved. Ticket 11 (P10) is claimed: built and verified, with onside kicks (+30%) and the Player gates (ticket 12) open. Open for the operator: ticket 12, and offsetting fouls on a Kickoff return (the Rulebook requires every action Event cancelled, but `kickFirstTouch` is always recorded). Done since: up to two fouls per Play with offsetting fouls; Game IDs keyed by League (SIM1 and DEFAULT both hold gm0001 to gm0272); no fouls on extra points and conversions, approved by the operator.

## Verification
`npm run check` passed (452 tests, 452 passed) after the two-foul and League-keyed Game ID changes. `db:rebuild`, `sim:season` SIM1 seed 1 (55.0 s), and `db:validate` pass. `npm run sim:sweep -- --seeds 10` (P9) gave 2720 Games, 0 failures. `db:validate` passes.

## Pending approvals
Commit of P10. How to close the open calibration boxes and the program.

## Next action
On approval, commit P10 with ticket 11.
