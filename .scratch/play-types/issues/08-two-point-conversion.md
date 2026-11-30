# 08: Validate and persist Two Point Conversion success and failure

**What to build:** Validate all conversion-specific rushing and passing branches, with explicit success or failure and no defensive return or possession-change Events.

**Blocked by:** 04.

**Status:** resolved

- [x] Reuse Rush and Pass action and participant rules, retaining Two Point Conversion classification for runs, scrambles, completions, incompletions, sacks, and turnovers. Do not add setup, hold, touchdown, or kneel branches.
- [x] Expand all confirmed prefixes. Success ends with twoPointConversionGood identifying scorer; every failed action ends with a playerless twoPointConversionFailed Event.
- [x] Interception proceeds immediately to failure. Either fumble recovery ends with a playerless tackle and failure, without advance or possession change. Reject defensive returns, safeties, and unrecovered fumbles.
- [x] Play Yard Gain is null. Preserve signed movement on run, completion, sack, and interception, zero on incomplete pass, and null on setup, recovery, ending, and result Events. Direct dropback fumbles are at the line of scrimmage.
- [x] Retain original-action Play participants through recovery. Verify touchdown-Drive membership versus transition membership after transition or defensive-return touchdowns and preserve exact serialized grouping nulls.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented all 31 expanded Two Point Conversion branches, explicit result Events, terminal recoveries, and no possession-change Events or defensive returns. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
