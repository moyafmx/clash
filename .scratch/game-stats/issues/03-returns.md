# 03: Returns

**What to build:** Read kickoff, punt, interception, fumble, and field-goal return results, with correct family continuity across possession changes and stored continuation Plays.

**Blocked by:** 02: Offensive production and ball security.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Implement all specified return counts, yards, touchdowns, and longest metrics, including the new fumble-return and field-goal-return properties.
- [ ] Credit one return to the Player starting a recorded return action, including a zero-yard return. A recovery with no return action contributes no return count; subsequent own-Team recovery movement adds no attempt.
- [ ] Preserve the return family across self- and teammate recoveries until opponent possession. An opponent fumble recovery and subsequent advance starts the fumble-return family.
- [ ] Count opponent blocked-punt returns in punt-return statistics. Include both blocked field goals and unblocked missed field goals in field-goal-return statistics.
- [ ] Classify return touchdowns by the continuing family; prevent crediting an offensive touchdown as well as a return touchdown for the same score.
- [ ] Include explicit unassigned Team contributions and nullable unassigned longest properties. Exclude returns from offensive total_yards.
- [ ] Verify recorded return boundaries, carrier changes, consecutive turnovers, zero and negative returns, and continuation Plays against independently expected TypeScript and SQL results. Extend the existing supported records without inventing movement absent from Events.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
