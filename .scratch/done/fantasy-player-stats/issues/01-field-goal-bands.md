# 01: Split long field goal bands

**What to build:** Report attempts and makes separately for kicks of 50–59 yards and 60 yards or more.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Replace fgAttempts50Plus and fgMade50Plus with fgAttempts50To59, fgMade50To59, fgAttempts60Plus and fgMade60Plus across all consumers.
- [x] Test makes and misses at 49, 50, 59 and 60 yards. Preserve shorter bands, blocked attempts and longest kick. The two new bands sum to the previous totals.
- [x] Verify TypeScript and SQL agree on recorded Plays, JSON round trips and schema validation. Update applicable Team Game Stats, Rank Metrics and Allowed twins, generated artifacts and documentation.
- [x] Add regression tests using validated Game fixtures and run `npm run check:fast`.

## Comments

Implemented the approved change to report attempts and makes separately for kicks of 50–59 yards and 60 yards or more. Verified with targeted Game Stats tests, DuckDB round trips, representation checks and the pre-commit fast tier.
