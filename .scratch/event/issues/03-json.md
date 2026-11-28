# 03: Serialize Events and verify complete gameplay round trips

**What to build:** All five Event fields survive TypeScript, SQL, and flat JSON conversion, and complete gameplay examples include validated Events for every Play.

**Blocked by:** 01 — Define and validate Event in TypeScript; 02 — Persist and audit Events in DuckDB.

**Status:** resolved

- [x] Add a row type and public parsing/conversion at the existing row boundary for game_id, play_id, event_id, event_order, and event_name.
- [x] Require all five fields with no nulls; preserve numeric values and camelCase Event Names. Reject malformed or invalid rows through existing model validation.
- [x] Verify round trips through the actual in-memory DuckDB schema and JSON text, including IDs with gaps and ID order different from Event order.
- [x] Extend shared complete gameplay fixtures with syntactically valid illustrative Event Names and at least one Event per Play; validate the batch without inventing a recognized-name catalogue or Play-Type-specific sequences.
- [x] Exercise complete database validation on the shared fixtures while preserving existing Play/Game State checks. Verify restored Events and their ordering and relationships.
- [x] Test accepted name and numeric boundaries, malformed values, identity scope, ordering gaps, and missing partner records at the approved public seams.
- [x] Focused tests, required project checks, and the full suite pass. The actual database rebuild and validation pass. Follow all parent-spec scope limits.

## Comments

Implemented the five-field Event model, complete-batch Play/Event validation, DuckDB constraints and audit, and flat JSON mapping. Shared gameplay examples now include illustrative Events and pass complete database validation after round trips. All three tickets are complete. Verification: `npm run check` passed all 50 tests and source, formatting, type, and document checks; actual DuckDB rebuild and `npm run db:validate` passed. Standards and spec reviews reported no findings. Per the user's instruction, implementation remained on the current branch without creating an integration branch or worktrees.
