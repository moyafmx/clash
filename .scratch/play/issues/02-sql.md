# 02: Persist Play records with SQL constraints

**What to build:** Valid core Play records can be stored and read from the actual database, while the database rejects invalid row values and conflicting identities or ordering.

**Blocked by:** 01 — Define and validate Play in TypeScript. This edge preserves the approved TypeScript → SQL → JSON implementation order.

**Status:** resolved

## Acceptance criteria

- [x] Add the generated fact table fact_plays with all seven required columns corresponding to the agreed Play fields.
- [x] Use the composite primary key Game ID and Play ID, with Play IDs restricted to integers 1–998, and a foreign key to the existing Games table.
- [x] Use the existing Game ID string type, integer numeric fields, varchar(18) for Play Type, and varchar(7) for after-Play Clock status.
- [x] Enforce positive drive number and order, nonnegative duration, allowed Play Types and Clock statuses, and uniqueness of Game ID plus drive number plus Play order.
- [x] Preserve application responsibility for consecutive numbering, Initial Game State agreement, duration/Clock consistency, and drive ownership and boundary rules.
- [x] Preserve the Game State model's conditional application-level Play reference validation and exempt marker 999. Do not add a Drive table or a fictitious Play 999.
- [x] Integrate with the project's actual DuckDB schema and rebuild process, preferring ANSI SQL and existing PostgreSQL-compatible conventions. Do not switch database engines or treat generated Plays as fixed seed dimensions.
- [x] Demonstrate valid insertion and readback against the real schema in an in-memory DuckDB using existing testing conventions.
- [x] Verify rejection of missing Game references, duplicate composite identities, duplicate group ordering, invalid enumerations, invalid ranges, and Play ID 999.
- [x] Verify that the same Play number is valid in different Games and that order 1 is valid in different drive groups.
- [x] Rebuild the local database after schema changes and run required project checks. State which engine actually executed the SQL.

## Parent

The Play implementation spec in this feature's parent directory defines the constraints and the division of database and application responsibilities.

## Comments

Implemented the core Play model, contextual validation, real DuckDB persistence, and flat JSON mapping. All three Play tickets are complete. Verification: `npm run db:rebuild` and `npm run check` passed, including 25 tests. Standards review passed; two spec-review findings were fixed and re-reviewed with no remaining blockers. Game State remains a minimal contextual interface until its separate implementation is available.
