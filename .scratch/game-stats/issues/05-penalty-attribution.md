# 05: Penalty attribution

**What to build:** Read accepted penalty counts and yards for Players and Teams, including deterministic attribution for ambiguous named fouls and explicit unassigned credit for unnamed Team fouls.

**Blocked by:** 01: Completed-Game summaries.

**Status:** resolved

## Acceptance criteria

- [x] Use own-Play flags for accepted enforcement or the previous Play's flags when a Penalty Play has no flags, as specified.
- [x] When flags are ambiguous across Teams, identify the penalized Team using enforcement direction. When multiple named flags match that Team, choose the first matching flag in Event order.
- [x] Credit the selected Player with one accepted penalty and absolute enforced yards. Count unnamed accepted fouls only as explicit unassigned Team credit.
- [x] Reconcile Team penalty count and yards as summed Player values plus explicit unassigned values; unnamed fouls are the unassigned penalty contributions.
- [x] Include accepted penalties during conversions while excluding cancelled, declined, and offset-only outcomes from accepted-foul counts.
- [x] Expose accepted-enforcement information needed by later first-down and replay calculations without introducing an unsupported flag-to-outcome storage link.
- [x] Verify ambiguous flags, unnamed offensive and defensive fouls, separate enforcement Plays, zero enforced yards, and conversion penalties with independently expected TypeScript/SQL results.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved the ticket breakdown and testing seam, then authorized all remaining tickets on 2026-12-02, including parallel implementation where useful. Commit creation still requires approval of the proposed message under the user’s Git policy.

## Comments

- 2026-12-02: Implemented the slice through the completed-Game public calculator, independently authored SQL, generated TypeScript/SQL/JSON structures, and the separate Metric Reference. `npm run check` passes all 204 tests, including validated completed-Game expectations and real DuckDB/JSON round trips. `npm run db:rebuild` and `npm run db:validate` pass; persistent rebuild is seed-only. See [delivery evidence](../delivery.md). This resolution is prepared for the same approved implementation commit.
