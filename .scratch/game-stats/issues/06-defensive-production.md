# 06: Defensive production

**What to build:** Read defensive tackle, sack, interception, forced-fumble, recovery, and safety statistics with action-specific credit and explicit unassigned Team contributions.

**Blocked by:** 03: Returns.

**Status:** resolved

## Acceptance criteria

- [x] Cover all specified defensive metrics, reusing the return-family results for interception returns without counting them twice.
- [x] Credit solo and assisted tackles from the ordered assist and tackle Events.
- [x] Credit a named sacker with a tackle for loss directly. For a negative rush, credit the defenders on its terminating tackle. Later recovery or return tackles do not inherit the earlier loss.
- [x] Credit the named sacker with a solo tackle when the sack leads directly to a fumble without a tackle Event; avoid double counting a tackle already crediting that sack. A later recovery tackle is separate.
- [x] Calculate Team safeties from Recorded safety outcomes benefiting the Team. Assign Player credit only to named responsible defenders and preserve unnamed outcomes as explicit unassigned Team credit.
- [x] Exclude cancelled and conversion action and apply explicit unassigned and longest rules to applicable shared metrics.
- [x] Verify sack-fumbles, assists, later return tackles, recovery counts, unnamed safeties, and interception-return continuity with independently expected TypeScript/SQL results.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved the ticket breakdown and testing seam, then authorized all remaining tickets on 2026-12-02, including parallel implementation where useful. Commit creation still requires approval of the proposed message under the user’s Git policy.

## Comments

- 2026-12-02: Implemented the slice through the completed-Game public calculator, independently authored SQL, generated TypeScript/SQL/JSON structures, and the separate Metric Reference. `npm run check` passes all 204 tests, including validated completed-Game expectations and real DuckDB/JSON round trips. `npm run db:rebuild` and `npm run db:validate` pass; persistent rebuild is seed-only. See [delivery evidence](../delivery.md). This resolution is prepared for the same approved implementation commit.
