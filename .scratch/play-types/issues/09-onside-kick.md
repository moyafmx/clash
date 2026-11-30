# 09: Validate and persist Onside Kick success and receiving returns

**What to build:** Validate the five confirmed Onside Kick branches as Transition Plays with kicking-team initial possession, independently of ordinary Kickoff conventions.

**Blocked by:** 01.

**Status:** resolved

- [x] Require onsideKick first, no Snap, kicking-team initial possession, and recovery by one Team. Use onsideKickSuccessful for kicking-Team recovery and onsideKickFailed for receiving-Team recovery.
- [x] Success ends in a playerless tackle without possession change or return. Failure has possession change before onsideKickReturn and one of four ordinary return endings, including zero-yard return.
- [x] Enforce confirmed Event participants: kicker as Related Player on kick, recoverer as Related Player on result, receiving recoverer as Related Player on possession change and Main Player on return, and ordinary ending roles.
- [x] Play Main Player is kicker and Related Player is recoverer, except null when kicker recovers. Do not weaken the distinct-Player constraint.
- [x] Keep Play Yard Gain and both Drive fields null. A 12-yard kick and five-yard receiving return record plus 12 and plus 5 on their respective movement Events; other Event Yard Gains are null.
- [x] Reject fumbles, safeties, outcomes without recovery, successful-recovery returns, and ordinary Kickoff initial-possession assumptions. Verify next scrimmage Drive ownership and transition conversion after return touchdown.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented the five Onside Kick branches with kicking-team initial possession, success and failure terminology, receiving returns, and distinct Player handling when the kicker recovers. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
