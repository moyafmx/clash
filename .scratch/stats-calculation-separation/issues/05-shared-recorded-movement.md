# 05: Consolidate recorded movement interpretation

**What to build:** Reuse shared Recorded Event movement facts while retaining distinct offensive, defensive, and advancement credit policies.

**Blocked by:** None (can start immediately).

**Status:** resolved

- [x] Concentrate genuinely shared within-Play movement facts and keep calculation internals private to the replaceable implementation.
- [x] Preserve sack versus rushing-attempt distinctions, conversion exclusions, recovery families, cancelled Events, blocked kicks, first-down awards, and tackler attribution.
- [x] Verify independent expected metric values and real SQL parity at the completed-Game result seam. Do not expose new test-only credit interfaces.
- [x] Update relevant documentation and run focused tests. Resolve this ticket with evidence alongside its implementation.

## Comments

- 2026-12-03: Offense, defense and advancement consume shared ordered Recorded Event movement facts and retain their own credit rules. Full project checks pass, including independent expected values and SQL parity. Report: `tmp/test-results/2026-12-03_075036_coverage.txt`.
