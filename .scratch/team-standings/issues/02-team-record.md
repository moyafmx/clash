# 02: Add the Team Record to Rank Metrics

**What to build:** Add `games_won`, `games_lost`, and `games_tied` to `fact_team_rank_metrics` only, cumulative through each Week and carried across a bye, generated with the other Rank Metric SQL. `db:validate` checks they add up to `games_played`. Document them in METRIC-REFERENCE and the LDM. See [spec](../spec.md), "`fact_team_rank_metrics` columns".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The three columns exist in `fact_team_rank_metrics` and not in `fact_team_rank_metrics_allowed`.
- [ ] Tests cover a win, a loss, a tied Game, and a bye.
- [ ] `npm run check:fast` passes; `db:rebuild`, restoring SIM1, and `db:validate` pass.

## Comments
