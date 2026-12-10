# 02: Persist Game States with SQL constraints

**What to build:** Valid initial and final Game States can be stored and read from the actual database, while the database rejects inconsistent values, duplicate identities, and copied Team information that disagrees with the Game.

**Blocked by:** 01 — Define and validate Game State in TypeScript. This edge preserves the approved TypeScript → SQL → JSON implementation order.

**Status:** resolved

## Acceptance criteria

- [x] Add the generated fact table fact_game_states with all 16 required SQL columns corresponding to the agreed fields. Only down and yards_to_down allow null.
- [x] Use Game ID plus Play ID as the composite primary key, restrict Play ID to 1–999, and require game_state_sequence to equal play_id.
- [x] Use integer numeric columns, varchar(2) for period, varchar(7) for Clock status, and the existing reference string types for Game and Team IDs.
- [x] Enforce Game existence and agreement of copied home and away Team IDs with that Game through a composite foreign key with a supporting unique key, or an equivalent database-enforced relationship. Declare supporting constraints at table creation where the selected engine cannot add them later.
- [x] Enforce distinct Teams, possession identifying one of those Teams, nonnegative scores, and timeouts from 0 to 3.
- [x] Enforce yards_to_goal from 0 to 100 and explicit paired nullability for down and yards_to_down. When present, down is 1–4 and yards_to_down is positive and no greater than yards_to_goal. Account for SQL null semantics so partial pairs cannot pass a CHECK as unknown.
- [x] Restrict period to Q1, Q2, Q3, Q4, and OT. Ordinary states require positive remaining seconds and running or stopped status. Final marker 999 requires zero seconds, expired status, and null down and yards_to_down.
- [x] Preserve application responsibility for conditional ordinary Play references, Play-Type-specific nulls, Rulebook period limits, and completion context. Do not add a foreign key that requires a fictitious Play 999.
- [x] Integrate the schema and rebuild process with the current DuckDB engine, preferring ANSI SQL and the established PostgreSQL-compatible conventions. Do not switch engines or seed generated states as fixed dimensions.
- [x] Verify valid initial and final insertion/readback against the real schema in an in-memory DuckDB. Verify rejection of duplicate composite keys, missing Games, mismatched copied Teams, sequence mismatches, invalid possession, invalid ranges, partial nulls, unsupported Periods, zero initial Clocks, and invalid final states.
- [x] Verify that the same Play number may occur in different Games and at most one final state can exist per Game. Rebuild the local database after schema changes and run required checks; report the engine that actually executed the SQL.

## Parent

The Game State implementation spec in this feature's parent directory defines the constraints and division of database and application responsibilities. Preserve existing Play persistence and its final-state reference exception.

## Comments

Implemented Game State parsing and contextual checks, DuckDB persistence, and all 16 JSON row fields with explicit nulls. Play context now derives its initial-state shape from GameState. The existing Play implementation is reused; Rulebook facts remain supplied context. Verification: actual `npm run db:rebuild` passed; `npm run check` passed all 34 tests plus source, formatting, type, and document checks. Standards and spec reviews have no remaining findings after improving the final-state round-trip fixture.
