# 02: Calculate both Rank Metric tables' metric columns in TypeScript

**What to build:** A TypeScript calculation takes one League's ID, Season ID, Teams, Scheduled Games, and Team Game Stats, and returns, for every complete Week, a row per Team for both Rank Metric tables (own and Allowed). Each row has `games_played` and, for every metric in `RANK_METRICS`, its total, per-Game average, total rank, and per-Game rank. Rows use the tables' snake_case columns and the SQL's values. See the spec's Implementation Decisions.

**Blocked by:** 01

**Status:** resolved

- [x] Only complete Weeks have rows: the Week and every earlier Week have all their Scheduled Games' Team Game Stats
- [x] A Team on bye keeps its totals and is still ranked; every Team in the schedule has a row each complete Week
- [x] Tied values share a rank and the next rank skips (standard competition ranking); the direction follows `best` and the table's reversal
- [x] A Team with no Games played has null per-Game averages and per-Game ranks, and total ranks that count its zero totals
- [x] A metric with several sources sums them; the Allowed table reads the opponent's values
- [x] Fast tests on hand-built Leagues cover each criterion above
- [x] The DuckDB tests require these columns to equal the SQL's for both tables on the hand-built Leagues in the Rank Metric tests
- [x] `npm run check:fast` passes

## Comments

2026-12-16: `calculateRankMetrics` in `src/rank-metrics.ts` returns both tables' identity, `games_played`, and metric columns for complete Weeks. Fast tests in `test/rank-metrics-calculation.test.ts` (bye, ties, incomplete Week, zero Games, composite sources, fewest first, Allowed reversal). `test/rank-metrics.test.ts` compares the TypeScript columns with the SQL on two stored Leagues. Verified: `npm run check:fast` and `node --test test/rank-metrics.test.ts` pass.
