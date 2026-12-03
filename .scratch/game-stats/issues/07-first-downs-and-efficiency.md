# 07: First downs and down efficiency

**What to build:** Read rushing, passing, and penalty first downs and third- and fourth-down efficiency using credited action rather than stored Play Type alone.

**Blocked by:** 02: Offensive production and ball security, 05: Penalty attribution.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Classify first downs by the continuing rushing or passing family or independent penalty award, including own-Team recoveries.
- [ ] Count rushing and passing touchdowns as first downs regardless of the line to gain. Return touchdowns earn no first down.
- [ ] Credit an action reaching the line to gain as the Period ends without needing a subsequent Play. Do not award action-earned first-down credit after opponent possession.
- [ ] Credit both an action-earned first down and a separately awarded subsequent penalty first down when records establish both; do not infer two awards merely from a resulting down-1 state.
- [ ] Count third- and fourth-down attempts from credited rushing attempts, pass attempts, or sacks. Conversions require a rushing or passing first down, including qualifying touchdowns; penalty-only first downs do not convert.
- [ ] Apply the agreed simpler replay rule: accepted offensive enforcement causing the same Team to replay the same down excludes the attempt and conversion regardless of enforcement spot, while preserving credited Player yards.
- [ ] Verify touchdowns, Period endings, same-down first-down action, retained versus cancelled action, separate enforcement, recovery families, and replay exclusions with independent expected values and TypeScript/SQL parity.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
