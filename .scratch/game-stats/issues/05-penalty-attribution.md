# 05: Penalty attribution

**What to build:** Read accepted penalty counts and yards for Players and Teams, including deterministic attribution for ambiguous named fouls and explicit unassigned credit for unnamed Team fouls.

**Blocked by:** 01: Completed-Game summaries.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Use own-Play flags for accepted enforcement or the previous Play's flags when a Penalty Play has no flags, as specified.
- [ ] When flags are ambiguous across Teams, identify the penalized Team using enforcement direction. When multiple named flags match that Team, choose the first matching flag in Event order.
- [ ] Credit the selected Player with one accepted penalty and absolute enforced yards. Count unnamed accepted fouls only as explicit unassigned Team credit.
- [ ] Reconcile Team penalty count and yards as summed Player values plus explicit unassigned values; unnamed fouls are the unassigned penalty contributions.
- [ ] Include accepted penalties during conversions while excluding cancelled, declined, and offset-only outcomes from accepted-foul counts.
- [ ] Expose accepted-enforcement information needed by later first-down and replay calculations without introducing an unsupported flag-to-outcome storage link.
- [ ] Verify ambiguous flags, unnamed offensive and defensive fouls, separate enforcement Plays, zero enforced yards, and conversion penalties with independently expected TypeScript/SQL results.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
