# 03: Each Week's Teams: Team Game Stats and Rank Metrics

**What to build:** each Week of the Season Export gains a `teams` section `{ team_game_stats, team_rank_metrics, team_rank_metrics_allowed }`, beside its `players` and `games` sections, not nested in them. Each list is sorted by `team_id`, and the rows use the table columns minus `league_id`, `season_id`, and `week`. The Rank Metric rows come from the TypeScript Rank Metric calculation, with no database. See `.scratch/season-export/spec.md`.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] `team_game_stats` has one row per Team that played that Week, counting every Player, including Players outside the export's Positions. A Team on bye has no row.
- [ ] `team_rank_metrics` and `team_rank_metrics_allowed` have all 32 Teams every Week, byes included, with Team Record, Division Rank, and Conference Rank.
- [ ] Fast tests cover a bye Week, and check that the Rank Metric rows equal the calculation's rows for that Week with the three columns dropped.
- [ ] `npm run check:fast` passes.
- [ ] If ticket 02 is already done, resolve the spec as described in `docs/agents/issue-tracker.md`, and confirm with a seed-1 run that the file is about 20 MB.
