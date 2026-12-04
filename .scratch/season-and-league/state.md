# Season and League checkpoint

## Scope and approved decisions

The [spec](spec.md) is ready for implementation. The approved design includes six core entity shapes and five Game record table changes, a seed-only cutover, and a default 2026 League with the existing 272-matchup schedule and zero Games. Player status tracking across Weeks is deferred.

## Working state

Spec published on `stats-sql-integration` at baseline `d0568ca`. Glossary and design docs were updated during review. Ticket 01 implemented on the storage branch and verified through focused DuckDB tests. Ticket 02 covers integration and the persistent cutover.

## Verification and next action

The design docs passed the documentation check. Temporary DuckDB acceptance checks passed. Run the full project check pipeline, integrate, then rebuild and inspect the persistent local database.
