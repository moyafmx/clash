# 02: Offensive production and ball security

**What to build:** Read complete passing, receiving, rushing, sack-suffered, and ball-security lines, with own-Team recovery movement and touchdowns classified in their continuing offensive family and reconciled offensive Team totals.

**Blocked by:** 01: Completed-Game summaries.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Cover all specified passing, receiving, rushing, fumbles, and fumbles_lost metrics, including targets, longest values, sacks suffered, and sack yards.
- [ ] Continue own-Team recovery movement as rushing or passing/receiving until opponent possession. Credit the carrier without another attempt or reception; credit the original passer with full continuing passing yards and a continuing receiving touchdown.
- [ ] Classify a direct dropback fumble without a sack as one rushing attempt plus its signed loss. Retain a recorded sack and sack yards when present, but treat subsequent own-Team recovery movement as rushing without another attempt.
- [ ] Classify kicking-Team recovery advances after blocked kicks as rushing without an attempt when actual advance movement is recorded. Do not interpret kick-travel yards as a recovery advance.
- [ ] Calculate net_pass_yards, total_yards, and turnovers with the agreed formulas. Include blocked-kick rushing movement in total_yards and exclude opponent-return movement.
- [ ] Calculate Game-level longest candidates from each Player's signed movement within a continuing action; passing candidates include the full action. Preserve negative-only maxima and exclude no-action Player rows from Team maxima.
- [ ] Add explicit unassigned additive columns and nullable unassigned longest properties for applicable shared metrics. Count valid Team action even where Player attribution is absent.
- [ ] Exclude cancelled action and conversion action. Verify recovery touchdowns, passing/receiving reconciliation including unassigned credit, negative yardage, determinism, and independent TypeScript/SQL parity.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
