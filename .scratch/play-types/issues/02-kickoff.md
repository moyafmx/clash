# 02: Validate and persist every ordinary Kickoff branch

**What to build:** Accept precisely the six confirmed Kickoff branches with receiving-team possession and no Drive assignment, through complete-Game validation and persistence.

**Blocked by:** 01.

**Status:** resolved

- [x] Accept kickoff followed by touchback, fair catch, or return ending in an inbounds tackle, forced exit, voluntary exit, or touchdown. Require a return Event even for zero yards; reject bare kickoff, Snap, fumbles, safeties, and ordinary kick out-of-bounds branches.
- [x] Enforce all required Event and Play participants in the Kickoff tables, including kicker as Related Player, returner or fair catcher as Play Main Player, and null Main Player on touchback Plays.
- [x] Retain receiving-team possession throughout; kick movement toward its own goal is negative, return movement toward the opposing goal is positive, ending Event Yard Gain is null, and Play Yard Gain is null.
- [x] Verify return touchdown, conversion, and next kickoff form consecutive transitions without allocating a Drive. The next scrimmage Play begins the next Drive.
- [x] Reject invalid near-neighbor sequences, missing roles, wrong Team references, incorrect nulls or distances, and misplaced boundary markers while preserving independent Event identity and order.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented the six ordinary Kickoff branches with participant, possession, distance, and transition validation. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
