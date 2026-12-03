# 03: Returns

**What to build:** Read kickoff, punt, interception, fumble, and field-goal return results, with correct family continuity across possession changes and stored continuation Plays.

**Blocked by:** 02: Offensive production and ball security.

**Status:** resolved

## Acceptance criteria

- [x] Implement all specified return counts, yards, touchdowns, and longest metrics, including the new fumble-return and field-goal-return properties.
- [x] Credit one return to the Player starting a recorded return action, including a zero-yard return. A recovery with no return action contributes no return count; subsequent own-Team recovery movement adds no attempt.
- [x] Preserve the return family across self- and teammate recoveries until opponent possession. An opponent fumble recovery and subsequent advance starts the fumble-return family.
- [x] Count opponent blocked-punt returns in punt-return statistics. Include both blocked field goals and unblocked missed field goals in field-goal-return statistics.
- [x] Classify return touchdowns by the continuing family; prevent crediting an offensive touchdown as well as a return touchdown for the same score.
- [x] Include explicit unassigned Team contributions and nullable unassigned longest properties. Exclude returns from offensive total_yards.
- [x] Verify recorded return boundaries, carrier changes, consecutive turnovers, zero and negative returns, and continuation Plays against independently expected TypeScript and SQL results. Extend the existing supported records without inventing movement absent from Events.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user authorized ticket 03 after the ticket 02 checkpoint. Work remains sequential, without parallel workstreams. Do not begin ticket 04 or any later ticket without explicit permission.

## Comments

- 2026-12-02: Implemented all 19 specified return properties across kickoff/onside-kick, punt, interception, fumble, and field-goal returns, with explicit unassigned Team counterparts and nullable unassigned longest values. Return initiators receive counts where specified, including zero-yard actions; subsequent own-Team recovery movement retains its family without another count. Opponent possession ends the old category, and explicit fumble returns start the new one across continuation Plays. Return touchdowns remain separate from offensive touchdowns, and return movement is excluded from offensive total yards.
- Structure and reference: extended the existing generator and metric engine rather than adding a second calculator. Renamed their internal offensive-only names and migrated callers to the shared Game metric names; no compatibility aliases remain. SQL return attribution is independently authored and joined with offensive credit. Updated TypeScript, SQL, JSON, participation, the Metric Reference, and the logical model. Existing Event grammar is unchanged, including its exclusion of onside-kick fumbles. Interception count, fair catches, and kicking totals remain for their designated later tickets.
- Verification: red/green development at the approved completed-Game result seam; independently expected return values, all five families, own and teammate recoveries, blocked kicks, missed field goals, return touchdowns, zero/negative returns and longest, absent return action, cancellation, and split turnovers. Real in-memory DuckDB SQL/TypeScript parity, materialized-summary auditing, JSON round trips, and explicit unassigned property validation pass. `npm run check` passed all 155 tests plus source, generation, lint, type, and documentation checks.
- Database: `npm run db:rebuild` loaded 32 Teams, 1,664 Players, and 272 Games from seed JSON; `npm run db:validate` passed. Generated calculation examples were verified in-memory, not inserted into the persistent seed database.
- Standards review: performed sequentially against ticket 02 checkpoint 3b3ffd6 and current repository instructions. The credit helper now uses named arguments. No remaining findings.
- Spec review: performed sequentially against ticket 03 and settled feature requirements; no remaining findings. No later-ticket implementation was started.
- Checkpoint: implementation and verification complete; awaiting approval of commit message `feat(stats): calculate game return statistics`. Resolve this ticket and check the final acceptance item in that approved commit. Leave the parent feature and tickets 04–09 open.

- 2026-12-02: User explicitly approved the proposed commit message and authorized ticket 04. Resolving ticket 03 in its approved checkpoint.
