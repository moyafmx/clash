# 05: Track offensive fumble returns

**What to build:** Credit a teammate recovering on offense before possession changes with offensiveFumbleReturns, offensiveFumbleReturnYards and offensiveFumbleReturnTouchdowns.

**Blocked by:** 04 Correct self-recovery attribution

**Status:** resolved

- [x] Count zero-yard recoveries, keep losses signed and omit a longest-return metric. Exclude self-recoveries and returns after opponent possession. Test repeat fumbles and preserve general recovery counts.
- [x] A 30-yard completion followed by a teammate recovery and 15-yard score gives 30 passing and receiving yards, 15 recovery yards and only the recoverer a Touchdown. Test rush and sack origins too.
- [x] Gains up to scrimmage reduce the original loss. An eight-yard sack followed by a 13-yard teammate advance leaves one sack, zero sack yards and five recovery yards. Test partial gains and backward movement.
- [x] Keep Team total yards equal to net passing plus rushing. Exclude teammate recovery movement from passing, receiving and rushing longest gains.
- [x] Verify TypeScript and SQL agree on recorded Plays, JSON round trips and schema validation. Update applicable Team Game Stats, Rank Metrics and Allowed twins, generated artifacts and documentation.
- [x] Add regression tests using validated Game fixtures and run `npm run check:fast`.

## Comments

Implemented the approved change to credit a teammate recovering on offense before possession changes with offensiveFumbleReturns, offensiveFumbleReturnYards and offensiveFumbleReturnTouchdowns. Verified with targeted Game Stats tests, DuckDB round trips, representation checks and the pre-commit fast tier.
