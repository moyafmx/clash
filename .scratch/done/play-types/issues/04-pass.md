# 04: Validate and persist Pass outcomes and turnover branches

**What to build:** Validate the complete Pass model, including completions, incompletions, sacks, interceptions, touchbacks, and bounded fumbles, while keeping scrambles classified as Rush.

**Blocked by:** 03.

**Status:** resolved

- [x] Expand every confirmed branch. Require Snap and dropback, QB as completion Main Player, receiver as Related Player, completion distance including movement after catch, and explicit endings or fumbles.
- [x] Accept zero-yard incompletions with optional receiver, sack loss followed by regular tackle, and completion and sack safeties. Reject dropback followed by run as Pass.
- [x] Validate interception participants, signed interception distance capped at goal line, possession change, and return. Require zero-yard returns and support both touchback variants with ordinary tackle participants where present.
- [x] Reuse Rush recovery rules for direct dropback, completion, and sack fumbles. Direct dropback fumbles occur at the line of scrimmage; sack-fumbles branch before tackle. Retain both original-fumble touchbacks.
- [x] An interception-return fumble ends after either recovery with a playerless tackle and possession change when required. Reject return safeties, return-fumble touchbacks, third fumbles, and further movement after terminal recovery.
- [x] Retain original passing-action Play participants. Verify interception 15 and return 20 gives minus 5 on Play Yard Gain while component Event distances remain relative to their own Possession Teams.
- [x] Provide validated passing-action rules reusable by Two Point Conversion without imposing ordinary Pass endings or defensive returns on conversion branches.
- [x] Verify acceptance, rejection, and exact values through existing completed-batch validation and real DuckDB and flat JSON round trips. Do not add a simulator or a new test harness.
- [x] Update affected model declarations, row mappings, SQL constraints, validated fixtures, executable examples, and stored-database auditing together. Preserve identity, Player membership, Game State, and Clock guarantees.
- [x] Run required project checks. Rebuild and validate the database after schema changes, distinguishing seed loading from queried generated example records.

## Comments

Implemented all 43 expanded Pass branches with shared passing-action checks, interceptions, original and return fumbles, touchbacks, and net Yard Gain. Verification: `npm run check` passed all 75 tests, including expansion of all 160 confirmed branches, complete-Game fixtures validated before use, real in-memory DuckDB and JSON round trips, and invalid-record regressions. `npm run db:rebuild` and `npm run db:validate` passed. The persistent rebuild loaded dimension seeds only; generated example records were verified in memory. Standards and Spec review findings were fixed and re-reviewed with no outstanding findings.
