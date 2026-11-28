# 01: Define and validate Event in TypeScript

**What to build:** Application code can parse the five-field Event record and validate the one-to-many Play/Event relationship in a complete batch.

**Blocked by:** None (can start immediately).

**Status:** resolved

- [x] Implement gameId, playId, eventId, eventOrder, and eventName, reusing GameId and PlayId and introducing validated EventId and EventName types.
- [x] Enforce positive SQL-compatible integer IDs and order; Event ID and order remain independent and IDs may have gaps.
- [x] Trim names and require 1–60 ASCII characters matching a lowercase first letter followed by letters or digits; preserve internal capitalization.
- [x] Validate existing Play references using the full Game/Play key, unique Event identities and order, consecutive ordering from one, and at least one Event per complete Play.
- [x] Reject the final-state marker 999 as an Event's Play reference. Empty batches are valid only if no Plays need Events.
- [x] Test through public parsing and batch-validation boundaries. Cover name and numeric boundaries, malformed inputs, gaps, duplicates, cross-Game mismatches, and permitted gaps in Event IDs.
- [x] Follow the parent Event spec, without adding a recognized-name catalogue, payload, Event Type concept, or Play-Type-specific rules. Focused tests and typechecking pass.

## Comments

Implemented the five-field Event model, complete-batch Play/Event validation, DuckDB constraints and audit, and flat JSON mapping. Shared gameplay examples now include illustrative Events and pass complete database validation after round trips. All three tickets are complete. Verification: `npm run check` passed all 50 tests and source, formatting, type, and document checks; actual DuckDB rebuild and `npm run db:validate` passed. Standards and spec reviews reported no findings. Per the user's instruction, implementation remained on the current branch without creating an integration branch or worktrees.
