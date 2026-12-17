# 04: Cross-check a full Season: a simulated League in the DuckDB tests, plus db:validate

**What to build:** The DuckDB tests add a League built from a short seeded simulated schedule and require the SQL and TypeScript rows to be equal for both tables. `npm run db:validate` compares each stored League's Rank Metric tables with the TypeScript calculation, beside the existing SQL recalculation check. The module map and `sql/README.md` say where the calculation lives.

**Blocked by:** 03

**Status:** resolved

- [x] The simulated League's SQL and TypeScript rows are equal for both tables
- [x] `npm run db:validate` fails when a stored Rank Metric row differs from the TypeScript calculation, and passes on League DEFAULT
- [x] AGENTS.md and `sql/README.md` describe the TypeScript calculation; `npm run check:docs` passes
- [x] `npm run check` passes
- [x] The spec's Status is `resolved` and the folder has moved to `.scratch/done/`

## Comments

2026-12-16: `checkRankMetricsAgainstTypescript` in `src/db-validation.ts` compares every stored League's Rank Metric tables with `calculateRankMetrics`, row for row; `checkStoredRankMetrics` runs it after the SQL recalculation, so `npm run db:validate` includes it. A DuckDB test stores the Team Game Stats of a full 18-Week seed-1 simulated Season, requires both checks to pass on all 18 Weeks, and requires the TypeScript check to reject a changed Allowed row. AGENTS.md and `sql/README.md` updated. Verified: `npm run check` and `npm run db:validate` pass.
