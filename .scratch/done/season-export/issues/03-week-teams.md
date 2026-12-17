# 03: Each Week's Teams: Team Game Stats and Rank Metrics

**What to build:** each Week of the Season Export gains a `teams` section `{ team_game_stats, team_rank_metrics, team_rank_metrics_allowed }`, beside its `players` and `games` sections, not nested in them. Each list is sorted by `team_id`, and the rows use the table columns minus `league_id`, `season_id`, and `week`. The Rank Metric rows come from the TypeScript Rank Metric calculation, with no database. See `.scratch/done/season-export/spec.md`.

**Blocked by:** 01

**Status:** resolved

- [x] `team_game_stats` has one row per Team that played that Week, counting every Player, including Players outside the export's Positions. A Team on bye has no row.
- [x] `team_rank_metrics` and `team_rank_metrics_allowed` have all 32 Teams every Week, byes included, with Team Record, Division Rank, and Conference Rank.
- [x] Fast tests cover a bye Week, and check that the Rank Metric rows equal the calculation's rows for that Week with the three columns dropped.
- [x] `npm run check:fast` passes.
- [x] If ticket 02 is already done, resolve the spec as described in `docs/agents/issue-tracker.md`, and confirm with a seed-1 run that the file is about 20 MB.

## Comments

Done: each Week's `teams` section from `calculateRankMetrics`. Fast tests cover a bye Week (no Team Game Stats, still ranked), hand-checked points, Team Record, and Division Rank, and equality with the calculation's rows minus the three columns. Seed-1 file: 18 Weeks, 32 rows in each Rank Metric list, 22.2 MB.
