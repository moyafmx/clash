# 04: Correct self-recovery attribution

**What to build:** Keep self-recovery movement and scores in the original action category and handle a passer recovering behind scrimmage.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] An RB who rushes 20 yards, recovers their own fumble and advances 25 more for a score earns one 45-yard rush and one rushing Touchdown. Apply the same continuity to completions and their passer.
- [x] For a passer recovering their own sack fumble, test endings behind, at and beyond scrimmage. Retain the sack with net loss through the line. Beyond it, replace sack and defensive sack credit with one rush for net gain, including any rushing score.
- [x] Preserve fumble and recovery counts. Verify Player longest gains and Team net passing and total yards.
- [x] Verify TypeScript and SQL agree on recorded Plays, JSON round trips and schema validation. Update applicable Team Game Stats, Rank Metrics and Allowed twins, generated artifacts and documentation.
- [x] Add regression tests using validated Game fixtures and run `npm run check:fast`.

## Comments

Implemented the approved change to keep self-recovery movement and scores in the original action category and handle a passer recovering behind scrimmage. Verified with targeted Game Stats tests, DuckDB round trips, representation checks and the pre-commit fast tier.
