# Implement ANSI SQL schema for DuckDB

**Status:** resolved
**Blocked by:** None
**Source:** GitHub issue https://github.com/moyafmx/clash/issues/3; parent spec https://github.com/moyafmx/clash/issues/1. This ticket supersedes PostgreSQL-engine and dialect assumptions in those issues.

## What to build

Provide the documented schema for Simulated Teams, SimGames, and Players using ANSI-compliant SQL. DuckDB is the initial database engine; the database engine can be changed. The intended database file is `database/nonstop.duckdb`. Preserve the database and its contents while implementing and verifying the schema.

## Acceptance criteria

- [x] Define the documented tables, columns, types, keys, foreign keys, uniqueness rules, and checks, including all 21 Base Ratings and valid position combinations.
- [x] Use ANSI-compliant SQL; do not rely on PostgreSQL-specific regex operators or assume PostgreSQL is the execution engine.
- [x] Reject duplicate IDs and Team short names, missing Team references, identical home and away Teams, and invalid field values; prevent deletion or ID changes of referenced Teams.
- [x] Accept valid multi-character Player names, reject blank or whitespace-only names, and enforce the documented 60-character name limit on DuckDB.
- [x] Allow partial Team datasets and nonunique Player names; assign IDs outside the database, as specified.
- [x] Verify the actual schema and constraints using DuckDB, with isolated test data; preserve the existing database file and its data.
- [x] Explain any requirement that cannot be enforced with ANSI SQL on DuckDB instead of silently weakening it.

## Verification and remaining limitation

The schema passes isolated DuckDB constraint tests, including valid multi-character names, whitespace-only names, length limits, position combinations, and all 21 ratings. The existing database file was not modified.

Team short names do not change. The earlier parent-spec requirement to support renaming is superseded by the logical data model, so DuckDB's restriction on updating a referenced Team short name does not block this ticket.

## Acceptance review

All acceptance criteria passed. The project test suite passed with DuckDB 1.5.6 in memory. The schema also loaded in DuckDB CLI 2.0.0 and passed checks for valid names, blank and overlong names, duplicate short names, missing Team references, and identical game Teams. The database file was inspected read-only with DuckDB CLI 2.0.0 and contains no tables. Python DuckDB 1.5.6 cannot read its newer file format. The database file was not modified.
