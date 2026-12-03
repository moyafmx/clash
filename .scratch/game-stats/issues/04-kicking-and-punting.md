# 04: Kicking and punting

**What to build:** Read field-goal, extra-point, kickoff, onside-kick, punt, and fair-catch results that account for returns and final awarded field position under Clash's agreed rules.

**Blocked by:** 03: Returns.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Cover every specified field-goal attempt and made distance band, blocked attempts, longest made field goal, and extra-point attempts and makes.
- [ ] Use recorded successful field-goal Play distance; estimate misses and blocks from initial yards_to_goal plus 17. Apply the chosen distance consistently to attempt and made bands.
- [ ] Cover kickoff counts, signed kick distance, touchbacks, onside-kick attempts, and successful recoveries.
- [ ] Cover punt counts, gross yards, longest, touchbacks, blocked punts, and punts_inside_20.
- [ ] For inside-20, use receiving-Team final awarded position after the complete action including returns, recoveries, and enforcement. Require receiving-Team possession inside its own 20 and exclude touchbacks and blocked punts.
- [ ] Count both kickoff and punt fair catches in fair_catches, without a return attempt.
- [ ] Allow conversion kicking statistics while excluding ordinary conversion action from other metric families. Include applicable explicit unassigned Team credit and longest values.
- [ ] Verify band boundaries, made versus estimated distances, blocked and missed kicks, fair catches, and final-position inside-20 cases with independently expected results and SQL parity.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
