# 04: Kicking and punting

**What to build:** Read field-goal, extra-point, kickoff, onside-kick, punt, and fair-catch results that account for returns and final awarded field position under Clash's agreed rules.

**Blocked by:** 03: Returns.

**Status:** resolved

## Acceptance criteria

- [x] Cover every specified field-goal attempt and made distance band, blocked attempts, longest made field goal, and extra-point attempts and makes.
- [x] Use recorded successful field-goal Play distance; estimate misses and blocks from initial yards_to_goal plus 17. Apply the chosen distance consistently to attempt and made bands.
- [x] Cover kickoff counts, signed kick distance, touchbacks, onside-kick attempts, and successful recoveries.
- [x] Cover punt counts, gross yards, longest, touchbacks, blocked punts, and punts_inside_20.
- [x] For inside-20, use receiving-Team final awarded position after the complete action including returns, recoveries, and enforcement. Require receiving-Team possession inside its own 20 and exclude touchbacks and blocked punts.
- [x] Count both kickoff and punt fair catches in fair_catches, without a return attempt.
- [x] Allow conversion kicking statistics while excluding ordinary conversion action from other metric families. Include applicable explicit unassigned Team credit and longest values.
- [x] Verify band boundaries, made versus estimated distances, blocked and missed kicks, fair catches, and final-position inside-20 cases with independently expected results and SQL parity.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user explicitly approved the ticket 03 checkpoint and authorized ticket 04 with 25% context remaining. Work remains sequential, without parallel workstreams. Do not begin ticket 05 or any later ticket without explicit permission.

## Comments

- 2026-12-02: Implemented all 26 specified kicking, punting, and fair-catch properties across TypeScript, SQL, JSON, row parsers, and explicit unassigned Team counterparts. Successful field goals use recorded distance; unsuccessful attempts use initial yards to goal plus 17. Field-goal longest directly maximizes made distance. Kickoff credit belongs to the kicker's Team, opposite the kickoff Event's possessing Team. Extra-point kicking counts without enabling ordinary conversion action statistics.
- Inside-20: uses final receiving-Team awarded possession and position after return continuations and linked enforcement. Exact own-20 is excluded, as are touchbacks, blocked punts, and kicking-Team possession. Linked enforcement borrows its flag from the preceding action; an independent following foul does not change the earlier punt award. Signed punt movement and longest remain preserved, including blocked-punt losses.
- Documentation: completed the separate Metric Reference's formulas and exceptions for these properties and updated the logical model, generated property table, and full JSON examples. The generator now distinguishes direct field-goal maximum from movement-derived longest statistics. The existing Event grammar and generation rules are unchanged.
- Verification: red/green work at the approved completed-Game result seam. Independent expected values cover every field-goal band boundary, actual versus estimated distance, all extra-point outcomes, kickoffs, onside outcomes, punts, fair catches, signed longest, linked versus independent enforcement, continuation turnovers, touchback/block exclusions, cancellation, and multiple field-goal makes. TypeScript/SQL parity, real in-memory DuckDB materialization and auditing, and JSON round trips pass. `npm run check` passed all 162 tests plus source, generation, lint, type, and documentation checks.
- Database: `npm run db:rebuild` loaded 32 Teams, 1,664 Players, and 272 Games from seed JSON; `npm run db:validate` passed. Generated statistic examples were verified in-memory, not inserted in the persistent seed database.
- Standards review: performed sequentially against ticket 03 checkpoint 52e2fc0 and repository instructions; no remaining findings.
- Spec review: performed sequentially against ticket 04 and settled feature requirements; no remaining findings. Ticket 05 has not started.
- Checkpoint: implementation and verification complete; awaiting approval of commit message `feat(stats): calculate kicking and punting statistics`. Resolve this ticket and check the final acceptance item in that approved commit. Leave the parent feature and tickets 05–09 open.

- 2026-12-02: User approved commit message `feat(stats): calculate kicking and punting statistics` and explicitly instructed not to start ticket 05. Resolving ticket 04 in the approved commit.
