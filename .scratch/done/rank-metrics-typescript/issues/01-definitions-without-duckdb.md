# 01: Make Rank Metric definitions loadable without DuckDB

**What to build:** The Rank Metric definitions (`RANK_METRICS`, `RANK_TABLES`) and the SQL and DDL generators live in a module that does not import DuckDB. Rebuilding and checking the stored Rank Metric tables, including the Division and Conference rank checks, move to a module that may import DuckDB. A check fails if the DuckDB-free module's import graph ever reaches `@duckdb/node-api`. Generated SQL, `npm run db:rebuild`, and `npm run db:validate` behave exactly as before.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Rank Metric definitions and generators load without loading DuckDB
- [x] A test or repository check fails when that module's import graph reaches `@duckdb/node-api`
- [x] `npm run check:stats-generated` passes: the generated SQL and schema are unchanged
- [x] The module map in AGENTS.md matches the new layout and `npm run check:docs` passes
- [x] `npm run check:fast` passes

## Comments

2026-12-16: `src/rank-metrics.ts` no longer imports DuckDB; `rebuildRankMetrics` moved to `src/league-games.ts`, `checkStoredRankMetrics` and the standing-rank checks to `src/db-validation.ts`. `test/rank-metrics-calculation.test.ts` walks the import graph. Verified: `npm run check:fast` passes (generated SQL unchanged), `test/rank-metrics.test.ts` DuckDB tests pass.
