# 05: Validate and persist Punt outcomes and blocked-kick recoveries

**What to build:** Validate ordinary and blocked Punt branches, including the specific recovery safety and terminal return-fumble branches, with null Play Yard Gain.

**Blocked by:** 03.

**Status:** resolved

- [x] Accept Snap and actual punt, ordinary returns, and fair-catch, touchback, out-of-bounds, and downed outcomes. Validate required zero-yard returns and possession change before normal no-return outcomes.
- [x] Enforce all Event and Play roles, including punter and long snapper on Snap, required downing Player, original returner on normal return summaries, and blocker on blocked summaries.
- [x] Use puntRecovered for kicking-Team recovery ending in a playerless tackle, with its permitted following safety identifying recoverer. Use puntLost for receiving-Team recovery followed by possession change and return.
- [x] Accept blocked punt out of bounds followed by possession change. Reject an unrecovered dead-inbounds blocked-punt branch.
- [x] Reuse shared recovery validation for return fumbles, ending after either recovery with a playerless tackle. Reject return safeties, return-fumble touchbacks, and further advance after recovery.
- [x] Keep Play Yard Gain null. Validate signed kick distance to reception, downing, boundary, or blocked recovery; cap touchback kick distance at the goal line. Return movement is separate and other Event distances are null.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented all 19 expanded Punt branches, blocked-kick recoveries, the permitted recovery safety, return fumbles, and null Play Yard Gain. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
