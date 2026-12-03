# 09: Complete-Game integration and delivery

**What to build:** Use the complete Player and Team statistics feature on mixed completed-Game records with a finished Metric Reference, equivalent executable TypeScript and SQL calculations, consistent storage, and reproducible delivery evidence.

**Blocked by:** 04: Kicking and punting, 06: Defensive production, 07: First downs and down efficiency, 08: Drives and possession time.

**Status:** resolved

## Acceptance criteria

- [x] Inventory every specified metric, identifier, explicit unassigned property, and nullable unassigned longest value. Verify a formula, documented exceptions, TypeScript/SQL/JSON structure, both executable calculations, and tests exist for each applicable item.
- [x] Complete the separate Metric Reference and cross-links from the glossary, conceptual model, and logical model. Replace superseded blanket recovery-as-rushing rules while retaining frozen historical documents.
- [x] Exercise mixed completed Games through the public result contract and real DuckDB/JSON round trips. Compare independently expected results as well as TypeScript/SQL equality.
- [x] Verify exact roster coverage, exactly two Team rows, final scores, deterministic recomputation, assigned-plus-unassigned reconciliation, passing/receiving reconciliation, longest maxima, participation proxy, and null snaps.
- [x] Run the full project test suite and required source, lint, type, and documentation checks. Rebuild the local database after schema/seed changes and validate the rebuilt database.
- [x] Report exactly where examples were verified and distinguish seed loading from generated record insertion. Claim persistent example rows only after querying them.
- [x] Ensure all documentation, data structures, JSON representations, SQL queries, TypeScript calculations, tests, and required ticket completion updates are tracked and committed under the user's Git policies. Obtain the required commit-message approval before creating commits.
- [x] Resolve each completed local ticket with verification evidence in its implementation commit. Resolve the parent spec only when all implementation tickets are resolved; do not mistake ticket publication for feature completion.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved the ticket breakdown and testing seam, then authorized all remaining tickets on 2026-12-02, including parallel implementation where useful. Commit creation still requires approval of the proposed message under the user’s Git policy.

## Comments

- 2026-12-02: Implementation and verification prepared. `npm run check` passes all 204 tests; source, generation, lint, type, and documentation checks pass. Rebuilt seed-only database validates. Final resolution awaits the pending observable penalty-first-down alignment answer and approved implementation commit. See [delivery evidence](../delivery.md).

- 2026-12-02: User approved observable penalty-first-down credit and the proposed commit message, and requested commit and push. Ambiguous unchanged first-and-goal awards remain uncredited. All acceptance criteria are complete; resolve with this implementation commit.
