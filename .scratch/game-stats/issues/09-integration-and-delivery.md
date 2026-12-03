# 09: Complete-Game integration and delivery

**What to build:** Use the complete Player and Team statistics feature on mixed completed-Game records with a finished Metric Reference, equivalent executable TypeScript and SQL calculations, consistent storage, and reproducible delivery evidence.

**Blocked by:** 04: Kicking and punting, 06: Defensive production, 07: First downs and down efficiency, 08: Drives and possession time.

**Status:** ready-for-agent

## Acceptance criteria

- [ ] Inventory every specified metric, identifier, explicit unassigned property, and nullable unassigned longest value. Verify a formula, documented exceptions, TypeScript/SQL/JSON structure, both executable calculations, and tests exist for each applicable item.
- [ ] Complete the separate Metric Reference and cross-links from the glossary, conceptual model, and logical model. Replace superseded blanket recovery-as-rushing rules while retaining frozen historical documents.
- [ ] Exercise mixed completed Games through the public result contract and real DuckDB/JSON round trips. Compare independently expected results as well as TypeScript/SQL equality.
- [ ] Verify exact roster coverage, exactly two Team rows, final scores, deterministic recomputation, assigned-plus-unassigned reconciliation, passing/receiving reconciliation, longest maxima, participation proxy, and null snaps.
- [ ] Run the full project test suite and required source, lint, type, and documentation checks. Rebuild the local database after schema/seed changes and validate the rebuilt database.
- [ ] Report exactly where examples were verified and distinguish seed loading from generated record insertion. Claim persistent example rows only after querying them.
- [ ] Ensure all documentation, data structures, JSON representations, SQL queries, TypeScript calculations, tests, and required ticket completion updates are tracked and committed under the user's Git policies. Obtain the required commit-message approval before creating commits.
- [ ] Resolve each completed local ticket with verification evidence in its implementation commit. Resolve the parent spec only when all implementation tickets are resolved; do not mistake ticket publication for feature completion.
- [ ] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [ ] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [ ] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [ ] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user approved this ticket breakdown and the testing seam. Ticket publication is authorized; implementation has not been authorized to start. Wait for a subsequent instruction to begin implementation.
