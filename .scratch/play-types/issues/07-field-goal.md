# 07: Validate and persist Field Goal distances and block returns

**What to build:** Validate all Field Goal outcomes and blocked-kick return branches, with NFL distance on good Field Goal Plays and null Play Yard Gain otherwise.

**Blocked by:** 03.

**Status:** resolved

- [x] Accept Snap, kick, and good, unblocked missed, or blocked results. Enforce all Event and Play roles from the confirmed tables; reject hold, fake attempts, and unblocked-miss returns.
- [x] Use fieldGoalRecovered for kicking-Team recovery ending in a playerless tackle. Use fieldGoalLost for defending-Team recovery followed by possession change and return, including zero yards.
- [x] Accept blocked kick out of bounds followed by possession change, four ordinary return endings, and both terminal return-fumble recoveries. Reuse recovery checks and reject all Field Goal safety and return-fumble-touchback branches.
- [x] Good Play Yard Gain records NFL kick distance, including 47 from the opponent's 37, without assuming a fixed seven-yard placement. Missed and blocked Plays have null Yard Gain; good kick and scoring Events do not duplicate the successful distance.
- [x] A blocked kick Event records signed line-of-scrimmage-to-recovery or boundary displacement, including minus 7 for a recovery seven yards behind the line. Recovery has null Yard Gain and return records subsequent movement separately.
- [x] Keep Play Main Player as kicker, Related Player null for good or unblocked missed kicks, and blocker for every blocked branch, even after recovery or return.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented the ten Field Goal branches, actual successful kick-distance validation, blocked-kick displacement, returns, and confirmed exclusions. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
