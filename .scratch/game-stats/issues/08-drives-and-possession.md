# 08: Drives and possession time

**What to build:** Read offensive Drive counts, summed starting positions, and time of possession including running Clock between Plays and the agreed attribution across turnovers and kicks.

**Blocked by:** 03: Returns, 05: Penalty attribution.

**Status:** resolved

## Acceptance criteria

- [x] Count distinct offensive Drive numbers for the Team and sum starting positions from each Drive's first Play. Transition Plays without a Drive do not invent offensive series.
- [x] Include Play Duration and elapsed running Clock between Plays, counting every elapsed interval exactly once. A 5-second Play plus 30 seconds of running Clock contributes 35 seconds.
- [x] Exclude stopped-Clock time and account for Period changes, untimed conversions, and overtime endings without requiring invented mid-action snapshots.
- [x] Credit the full elapsed turnover action to its starting Team, including opponent returns and separate continuation Plays. Opponent attribution begins after that complete action ends.
- [x] Always credit Kickoff and Onside Kick action time to the receiving Team regardless of recovery or possession, including all continuation Plays.
- [x] Cancelled action can still consume Clock time; statistical cancellation does not erase that elapsed time.
- [x] Verify Clock gaps, split turnovers, enforcement Plays, onside recoveries, Period boundaries, and overtime with independently expected possession totals and TypeScript/SQL parity.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved the ticket breakdown and testing seam, then authorized all remaining tickets on 2026-12-02, including parallel implementation where useful. Commit creation still requires approval of the proposed message under the user’s Git policy.

## Comments

- 2026-12-02: Implemented the slice through the completed-Game public calculator, independently authored SQL, generated TypeScript/SQL/JSON structures, and the separate Metric Reference. `npm run check` passes all 204 tests, including validated completed-Game expectations and real DuckDB/JSON round trips. `npm run db:rebuild` and `npm run db:validate` pass; persistent rebuild is seed-only. See [delivery evidence](../delivery.md). This resolution is prepared for the same approved implementation commit.
