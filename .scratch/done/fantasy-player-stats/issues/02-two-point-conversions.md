# 02: Credit two-point conversions

**What to build:** Credit successful Two Point Conversions to the Players who earned them.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A completed scoring pass increments passTwoPointConversions for the passer and receivingTwoPointConversions for the receiver. A scoring run increments only rushTwoPointConversions for the runner.
- [x] Keep receiving credit Player-only. Team passing plus rushing successes equal twoPointMade. Preserve Team attempts and count each success once.
- [x] Test failed, intercepted and nullified tries. Exclude conversion actions from ordinary touchdown and yardage totals.
- [x] Verify TypeScript and SQL agree on recorded Plays, JSON round trips and schema validation. Update applicable Team Game Stats, Rank Metrics and Allowed twins, generated artifacts and documentation.
- [x] Add regression tests using validated Game fixtures and run `npm run check:fast`.

## Comments

Implemented the approved change to credit successful Two Point Conversions to the Players who earned them. Verified with targeted Game Stats tests, DuckDB round trips, representation checks and the pre-commit fast tier.
