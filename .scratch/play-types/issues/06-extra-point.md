# 06: Validate and persist the three Extra Point outcomes

**What to build:** Validate only good, missed, and immediately blocked Extra Point branches, including their conversion context and null Yard Gain.

**Blocked by:** 01.

**Status:** resolved

- [x] Accept only Snap, extraPointKick, and one of extraPointGood, extraPointMissed, or extraPointBlocked. A block ends immediately. Reject hold, fake, recovery, and return branches.
- [x] Require holder and long snapper on Snap, kicker on kick and result, and blocker on blocked result. Play Main Player is kicker; Related Player is blocker only for a block and null otherwise.
- [x] Require null Yard Gain on Play and every Event. Mark result as final rather than ending at Snap or kick.
- [x] Accept a conversion only for the actual preceding touchdown scorer. Verify offensive-touchdown Drive membership versus transition membership after transition or defensive-return touchdowns through persistence.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented the three Extra Point outcomes with immediately terminal blocks, required roles, conversion grouping, and null Yard Gain. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
