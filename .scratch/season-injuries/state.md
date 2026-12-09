# Season injuries checkpoint
Updated: 2026-12-09

## Scope and approved decisions
[spec.md](spec.md): carry injuries across a Season's Weeks in `fact_injury_players`. Decisions Q1 to Q13 are in the spec. Excluded: one Week per run, re-simulating DEFAULT, out-of-position fallbacks.

## Working state
Branch `main`, not pushed. Commits: spec `2c0f8a0`, 01 `1383674`, 02 `511bcb7`, 03 `af37b7c`, 04 `e2a6407`; review fixes follow. Local DB holds DEFAULT and SIM1 (seed 1, with injuries).

## Progress
Tickets 01 to 04 resolved; spec resolved.

## Verification
`check:fast` passes (462 tests). `sim:sweep --seeds 10`: 0 failures. `sim:season` SIM1 seed 1 + `db:validate` pass. Full `npm run check` run at the end of the implementation.

## Pending approvals
Calibration accepted 2026-12-09. 0-Week injuries: draw is round(uniform(0, 2) × mean), operator choice A.

## Next action
None, pending the operator's review.
