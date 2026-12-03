# 02: Offensive production and ball security

**What to build:** Read complete passing, receiving, rushing, sack-suffered, and ball-security lines, with own-Team recovery movement and touchdowns classified in their continuing offensive family and reconciled offensive Team totals.

**Blocked by:** 01: Completed-Game summaries.

**Status:** resolved

## Acceptance criteria

- [x] Cover all specified passing, receiving, rushing, fumbles, and fumbles_lost metrics, including targets, longest values, sacks suffered, and sack yards.
- [x] Continue own-Team recovery movement as rushing or passing/receiving until opponent possession. Credit the carrier without another attempt or reception; credit the original passer with full continuing passing yards and a continuing receiving touchdown.
- [x] Classify a direct dropback fumble without a sack as one rushing attempt plus its signed loss. Retain a recorded sack and sack yards when present, but treat subsequent own-Team recovery movement as rushing without another attempt.
- [x] Classify kicking-Team recovery advances after blocked kicks as rushing without an attempt when actual advance movement is recorded. Do not interpret kick-travel yards as a recovery advance.
- [x] Calculate net_pass_yards, total_yards, and turnovers with the agreed formulas. Include blocked-kick rushing movement in total_yards and exclude opponent-return movement.
- [x] Calculate Game-level longest candidates from each Player's signed movement within a continuing action; passing candidates include the full action. Preserve negative-only maxima and exclude no-action Player rows from Team maxima.
- [x] Add explicit unassigned additive columns and nullable unassigned longest properties for applicable shared metrics. Count valid Team action even where Player attribution is absent.
- [x] Exclude cancelled action and conversion action. Verify recovery touchdowns, passing/receiving reconciliation including unassigned credit, negative yardage, determinism, and independent TypeScript/SQL parity.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user authorized ticket 02 after the ticket 01 checkpoint. Work remains sequential, without parallel workstreams. Do not begin ticket 03 or later tickets without explicit permission.

## Comments

- 2026-12-02: Implemented all 19 offensive Player metrics, the 14 shared Team metrics with 14 explicit unassigned properties, nullable unassigned longest values, and net passing yards, total yards, and turnovers. Updated the participation proxy to include implemented offensive contribution. Own recoveries preserve action families; direct dropback fumbles and sack recovery movement follow the agreed rushing rules. Opponent return movement is excluded from offensive yards while its fumbles remain counted.
- Structure and reference: added independently authored SQL attribution and score queries, generated TypeScript properties and row mappings, SQL columns/projections, and complete JSON examples. The committed generator's check mode verifies reproducibility. Updated the Metric Reference and affected model documents, replacing superseded blanket recovery-as-rushing language. Current blocked-kick own recoveries have no recorded advances; kick-travel distance is not invented as rushing movement.
- Verification: red/green tests at the approved completed-Game result seam, independent expected statistics, TypeScript/SQL parity, real DuckDB materialization and auditing, and JSON round trips. `npm run check` passed all 146 tests plus source, generation, lint, type, and documentation checks. `npm run db:rebuild` loaded 32 Teams, 1,664 Players, and 272 Games from seed JSON; `npm run db:validate` passed. Generated calculation examples were verified in-memory, not inserted in the persistent seed database.
- Standards review: performed sequentially against ticket 01 checkpoint 0185753 and current repository instructions; no remaining findings.
- Spec review: performed sequentially against ticket 02 and settled feature requirements; no remaining findings. Return statistics, kicking totals, defensive totals, penalties, down efficiency, and possession calculations remain for their own tickets.
- Checkpoint: implementation and verification complete; awaiting approval of commit message `feat(stats): calculate offensive game statistics`. Resolve this ticket and check the final acceptance item in that approved commit. Leave the parent feature and tickets 03–09 open.

- 2026-12-02: User instructed proceeding to ticket 03 after the proposed ticket 02 checkpoint. Resolving ticket 02 in that checkpoint; the parent feature remains open.
