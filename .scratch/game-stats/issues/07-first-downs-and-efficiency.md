# 07: First downs and down efficiency

**What to build:** Read rushing, passing, and penalty first downs and third- and fourth-down efficiency using credited action rather than stored Play Type alone.

**Blocked by:** 02: Offensive production and ball security, 05: Penalty attribution.

**Status:** resolved

## Acceptance criteria

- [x] Classify first downs by the continuing rushing or passing family or independent penalty award, including own-Team recoveries.
- [x] Count rushing and passing touchdowns as first downs regardless of the line to gain. Return touchdowns earn no first down.
- [x] Credit an action reaching the line to gain as the Period ends without needing a subsequent Play. Do not award action-earned first-down credit after opponent possession.
- [x] Credit both an action-earned first down and a separately awarded subsequent penalty first down when records establish both; do not infer two awards merely from a resulting down-1 state.
- [x] Count third- and fourth-down attempts from credited rushing attempts, pass attempts, or sacks. Conversions require a rushing or passing first down, including qualifying touchdowns; penalty-only first downs do not convert.
- [x] Apply the agreed simpler replay rule: accepted offensive enforcement causing the same Team to replay the same down excludes the attempt and conversion regardless of enforcement spot, while preserving credited Player yards.
- [x] Verify touchdowns, Period endings, same-down first-down action, retained versus cancelled action, separate enforcement, recovery families, and replay exclusions with independent expected values and TypeScript/SQL parity.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved the ticket breakdown and testing seam, then authorized all remaining tickets on 2026-12-02, including parallel implementation where useful. Commit creation still requires approval of the proposed message under the user’s Git policy.

## Comments

- 2026-12-02: Implementation and verification prepared. `npm run check` passes all 204 tests; source, generation, lint, type, and documentation checks pass. Rebuilt seed-only database validates. Final resolution awaits the pending observable penalty-first-down alignment answer and approved implementation commit. See [delivery evidence](../delivery.md).

- 2026-12-02: User approved observable penalty-first-down credit and the proposed commit message, and requested commit and push. Ambiguous unchanged first-and-goal awards remain uncredited. All acceptance criteria are complete; resolve with this implementation commit.
