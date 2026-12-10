# 03: Check Rank Metrics in db:validate

**What to build:** `db:validate` recomputes both Rank Metric tables from `fact_team_game_stats` and reports any difference. It also checks that ranks fall within 1..N (N = the League's Team count) and that only complete Weeks have rows. See [spec](../spec.md), "Validation".

**Blocked by:** 02

**Status:** resolved

- [x] A tampered rank, total, or a row for an incomplete Week fails validation (tested).
- [x] `db:validate` passes on a freshly rebuilt database.
- [x] `npm run check:fast` passes.

## Comments

**2026-12-09, implementation.** `checkStoredRankMetrics` in `src/rank-metrics.ts` runs at the end of `checkStoredDatabase`, so `db:validate` and every Game File load check both tables: first no rank above the League's Team count, then each table equal to its standalone recalculation (a changed, missing, or extra row fails, naming League, Week, and Team). LDM 0.65.

Assumption: like Game Stats, Rank Metrics may be unmaterialized. A League with no row in either table is not recalculated, so tests that store Team Game Stats directly still pass the audit. A League ranked in one table must match in both.

Verified: `test/rank-metrics.test.ts` covers a rank above the Team count, a changed total, a missing row, a missing table, and a row for an incomplete Week. The 14 DB test files that reach the audit pass (70 tests). `npm run check:fast` passes (466 tests, 0 failures). `db:rebuild` + `db:validate` on a scratch copy pass.
