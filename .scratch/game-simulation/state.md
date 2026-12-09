# Game simulation checkpoint
Updated: 2026-12-09

## Scope and approved decisions
Plan and decisions D1 to D5 are in [spec.md](spec.md). The operator reviewed the spec and approved starting P0. Each later phase waits for the operator's go. No Clash code imports, loads, or runs GameSim files. Calibration compares Season totals against the 272 legacy Games with a 30% gate.

## Working state
Branch `main`. P0 `42c6120` to P10 `57a400b` are committed (none pushed). Five behavior-preserving cleanup commits followed (`4164b49`, `c500d8d`, `9f48c43`, `cb71966`, `aa4c989`); see [the cleanup checkpoint](../game-simulation-cleanup/state.md). The local database holds DEFAULT and SIM1 (seed 1).

## Progress
Tickets 01 to 11 and 13 (in-game injuries) resolved; the operator resolved ticket 11 (P10) with two calibration boxes still open: onside kicks (+30%) in the spec, and the Player gates in ticket 12. Ticket 12 is wontfix: the operator keeps the derived Depth Charts. The spec is resolved: every box is checked, with onside kicks and the Player gate accepted rather than met. Offsetting fouls on a Kickoff return stay as is by operator decision (simplicity): the Rulebook requires every action Event cancelled, but `kickFirstTouch` is always recorded, so the first foul stands alone. Done since: up to two fouls per Play with offsetting fouls; Game IDs keyed by League (SIM1 and DEFAULT both hold gm0001 to gm0272); no fouls on extra points and conversions, approved by the operator.

## Verification
At P10, `npm run check` passed (452 tests) and `sim:season` SIM1 seed 1, `db:rebuild`, and `db:validate` passed. `npm run sim:sweep -- --seeds 10` (P9) gave 2720 Games, 0 failures. The cleanup commits keep seeded output byte-identical (pin script) and `npm run check:fast` green; the full `npm run check` has not been rerun since P10.

## Pending approvals
None. The spec is resolved.

## Next action
Operator: accept or reject ticket 13's calibration gate result (see its comment). A later ticket stores injuries and carries them across Games.
