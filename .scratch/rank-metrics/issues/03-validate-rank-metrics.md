# 03: Check Rank Metrics in db:validate

**What to build:** `db:validate` recomputes both Rank Metric tables from `fact_team_game_stats` and reports any difference. It also checks that ranks fall within 1..N (N = the League's Team count) and that only complete Weeks have rows. See [spec](../spec.md), "Validation".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] A tampered rank, total, or a row for an incomplete Week fails validation (tested).
- [ ] `db:validate` passes on a freshly rebuilt database.
- [ ] `npm run check:fast` passes.

## Comments
