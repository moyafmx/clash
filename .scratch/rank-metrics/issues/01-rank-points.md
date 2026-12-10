# 01: Rank Teams on points, own and Allowed

**What to build:** A thin end-to-end slice. Create `fact_team_rank_metrics` and `fact_team_rank_metrics_allowed` with the key, `games_played`, and the four `points_*` columns. Build them from `fact_team_game_stats` and rebuild a League's rows whenever its Games are stored or replaced. Only complete Weeks get rows; Teams on bye carry their values forward and are still ranked; ties share a rank and skip the next. Add the tables to the LDM and Rank Metric to the conceptual model. See [spec](../spec.md).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Both tables exist in the schema and LDM; the conceptual model names Rank Metric.
- [x] `points` own: rank 1 = most. Allowed: rank 1 = fewest.
- [x] A partly stored Week has no rows. A Team on bye keeps its totals and is ranked.
- [x] Storing or replacing a League's Games rebuilds that League's rows. `db:rebuild` fills DEFAULT.
- [x] Tests cover a bye, a tie, and a partly stored Week.
- [x] `npm run check:fast` passes.

## Comments

**2026-12-09, implementation.** `RANK_METRICS` in `src/rank-metrics.ts` defines the tracked metrics (here `points`); `scripts/generate-rank-metrics.ts` (`npm run stats:generate:rank-metrics`, checked by `check:stats-generated`) generates the two standalone queries in `sql/stats/` and both tables at the end of `sql/schema.sql`. `insertGameFiles` rebuilds a League's rows after its Game Stats; `replaceLeagueGames` deletes them with the League's other rows. LDM 0.64, conceptual model 0.39, schema contract and hash updated.

Assumptions: a Week has rows only when it and every earlier Week are complete; a League's Teams are the Teams of its Season's schedule; key is (`league_id`, `week`, `team_id`) (changed below).

Verified: `test/rank-metrics.test.ts` and `test/league-games.test.ts` pass; `npm run check:fast` passes (463 tests, 0 failures). `db:rebuild` and `db:validate` run on a scratch copy (not the local database): DEFAULT gets 576 rows per table.

**2026-12-09, operator follow-up.** Key is now (`league_id`, `season_id`, `week`, `team_id`), as the spec says; window partitions include the Season. ADR 0001 now states its naming rule covers tables that match one TypeScript type, so the Rank Metric table names conform. LDM 0.66.
