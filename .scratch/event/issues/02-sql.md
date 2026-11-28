# 02: Persist and audit Events in DuckDB

**What to build:** Event records persist in the actual database with identity and reference constraints, and complete-batch validation detects empty or nonconsecutive Play/Event groups.

**Blocked by:** 01 — Define and validate Event in TypeScript.

**Status:** resolved

- [x] Add generated fact_events with all five fields; use existing Game/Play reference types, integer IDs/order, and varchar(60) Event Names.
- [x] Enforce the composite primary key, composite Play foreign key, positive IDs/order, unique order per Play, full-string camelCase pattern, and explicit name length.
- [x] Verify real DuckDB rejects orphan Events, marker 999, duplicates, invalid values, unnormalized names, and names longer than 60 characters.
- [x] Add a SQL batch audit for Plays without Events and order gaps; retain the current Play/Game State audit.
- [x] Integrate both audits into the database validation command and rebuild validation. Keep low-level relationship functions scoped to their relationship.
- [x] Test real insertion/readback, shared numeric IDs in different Plays/Games, independently ordered IDs, empty groups, initial and internal order gaps, and a parent Play followed by its Events within a complete batch.
- [x] Preserve ANSI/PostgreSQL-compatible conventions and the current DuckDB engine; do not seed generated Events as dimensions. Rebuild succeeds and focused tests/typecheck pass.

## Comments

Implemented the five-field Event model, complete-batch Play/Event validation, DuckDB constraints and audit, and flat JSON mapping. Shared gameplay examples now include illustrative Events and pass complete database validation after round trips. All three tickets are complete. Verification: `npm run check` passed all 50 tests and source, formatting, type, and document checks; actual DuckDB rebuild and `npm run db:validate` passed. Standards and spec reviews reported no findings. Per the user's instruction, implementation remained on the current branch without creating an integration branch or worktrees.
