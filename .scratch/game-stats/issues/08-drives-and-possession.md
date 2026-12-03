# 08: Drives and possession time

**What to build:** Read offensive Drive counts, summed starting positions, and time of possession including running Clock between Plays and the agreed attribution across turnovers and kicks.

**Blocked by:** 03: Returns, 05: Penalty attribution.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Count distinct offensive Drive numbers for the Team and sum starting positions from each Drive's first Play. Transition Plays without a Drive do not invent offensive series.
- [ ] Include Play Duration and elapsed running Clock between Plays, counting every elapsed interval exactly once. A 5-second Play plus 30 seconds of running Clock contributes 35 seconds.
- [ ] Exclude stopped-Clock time and account for Period changes, untimed conversions, and overtime endings without requiring invented mid-action snapshots.
- [ ] Credit the full elapsed turnover action to its starting Team, including opponent returns and separate continuation Plays. Opponent attribution begins after that complete action ends.
- [ ] Always credit Kickoff and Onside Kick action time to the receiving Team regardless of recovery or possession, including all continuation Plays.
- [ ] Cancelled action can still consume Clock time; statistical cancellation does not erase that elapsed time.
- [ ] Verify Clock gaps, split turnovers, enforcement Plays, onside recoveries, Period boundaries, and overtime with independently expected possession totals and TypeScript/SQL parity.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
