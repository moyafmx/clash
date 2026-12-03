# 06: Defensive production

**What to build:** Read defensive tackle, sack, interception, forced-fumble, recovery, and safety statistics with action-specific credit and explicit unassigned Team contributions.

**Blocked by:** 03: Returns.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Cover all specified defensive metrics, reusing the return-family results for interception returns without counting them twice.
- [ ] Credit solo and assisted tackles from the ordered assist and tackle Events.
- [ ] Credit a named sacker with a tackle for loss directly. For a negative rush, credit the defenders on its terminating tackle. Later recovery or return tackles do not inherit the earlier loss.
- [ ] Credit the named sacker with a solo tackle when the sack leads directly to a fumble without a tackle Event; avoid double counting a tackle already crediting that sack. A later recovery tackle is separate.
- [ ] Calculate Team safeties from Recorded safety outcomes benefiting the Team. Assign Player credit only to named responsible defenders and preserve unnamed outcomes as explicit unassigned Team credit.
- [ ] Exclude cancelled and conversion action and apply explicit unassigned and longest rules to applicable shared metrics.
- [ ] Verify sack-fumbles, assists, later return tackles, recovery counts, unnamed safeties, and interception-return continuity with independently expected TypeScript/SQL results.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
