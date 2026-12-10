# 02: Add the Team Record to Rank Metrics

**What to build:** Add `games_won`, `games_lost`, and `games_tied` to `fact_team_rank_metrics` only, cumulative through each Week and carried across a bye, generated with the other Rank Metric SQL. `db:validate` checks they add up to `games_played`. Document them in METRIC-REFERENCE and the LDM. See [spec](../spec.md), "`fact_team_rank_metrics` columns".

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The three columns exist in `fact_team_rank_metrics` and not in `fact_team_rank_metrics_allowed`.
- [x] Tests cover a win, a loss, a tied Game, and a bye.
- [x] `npm run check:fast` passes; `db:rebuild`, restoring SIM1, and `db:validate` pass.

## Comments

**2026-12-09, implementation.** Both generated queries now join each Game's opponent row; the own query counts `games_won`, `games_lost`, and `games_tied` by comparing points. The three columns follow `games_played` in `fact_team_rank_metrics` only. METRIC-REFERENCE 0.19, LDM 0.68.

Assumption: "`db:validate` checks they add up to `games_played`" is a table CHECK constraint, so a bad row cannot even be stored; the recalculation check in `db:validate` also covers the three columns.

Verified: `test/rank-metrics.test.ts` covers a win, a loss, a tied Game, and a bye, and pins the column lists of both tables. `npm run check:fast` passes; DB tests that store Rank Metrics pass; scratch `db:rebuild` + `db:validate` pass.

