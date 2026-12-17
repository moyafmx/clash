# 04: Cross-check a full Season: a simulated League in the DuckDB tests, plus db:validate

**What to build:** The DuckDB tests add a League built from a short seeded simulated schedule and require the SQL and TypeScript rows to be equal for both tables. `npm run db:validate` compares each stored League's Rank Metric tables with the TypeScript calculation, beside the existing SQL recalculation check. The module map and `sql/README.md` say where the calculation lives.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] The simulated League's SQL and TypeScript rows are equal for both tables
- [ ] `npm run db:validate` fails when a stored Rank Metric row differs from the TypeScript calculation, and passes on League DEFAULT
- [ ] AGENTS.md and `sql/README.md` describe the TypeScript calculation; `npm run check:docs` passes
- [ ] `npm run check` passes
- [ ] The spec's Status is `resolved` and the folder has moved to `.scratch/done/`
