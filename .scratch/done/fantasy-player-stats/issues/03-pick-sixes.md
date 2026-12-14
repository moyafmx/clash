# 03: Track pick sixes thrown

**What to build:** Charge pickSixesThrown to any passer whose intercepted pass produces an interception return Touchdown.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Count once per recorded interception return Touchdown, including a continuing return after a teammate recovery. Preserve interceptions thrown and defensive credit.
- [x] Test multiple scores, a non-QB passer, a return stopped short, a nullified interception and a subsequent distinct fumble return score. Only qualifying returns count.
- [x] Verify TypeScript and SQL agree on recorded Plays, JSON round trips and schema validation. Update applicable Team Game Stats, Rank Metrics and Allowed twins, generated artifacts and documentation.
- [x] Add regression tests using validated Game fixtures and run `npm run check:fast`.

## Comments

Implemented the approved change to charge pickSixesThrown to any passer whose intercepted pass produces an interception return Touchdown. Verified with targeted Game Stats tests, DuckDB round trips, representation checks and the pre-commit fast tier.
