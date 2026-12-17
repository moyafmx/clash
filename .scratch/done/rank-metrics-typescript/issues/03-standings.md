# 03: Add Team Records, Division Ranks, and Conference Ranks to the TypeScript calculation

**What to build:** The own table's rows from the TypeScript calculation add `games_won`, `games_lost`, `games_tied`, `division_rank`, and `conference_rank`, matching the SQL's standings: win percentage, point differential per Game, points scored per Game, head-to-head among the Teams still tied, then the fixed draw (lowercase hex MD5 of `league_id|season_id|week|team_id`, ascending). Conference Ranks seed Division leaders first. Rows now match the tables column for column, in column order.

**Blocked by:** 02

**Status:** resolved

- [x] Team Records count wins, losses, and ties through the Week
- [x] Each tie-break step decides a Division Rank in a fast test, head-to-head and the fixed draw included
- [x] A Division leader is seeded above a wild card with a better Record
- [x] Head-to-head is .500 for a Team that has met none of the Teams still tied
- [x] The DuckDB tests require whole rows of both tables to equal the SQL's
- [x] `npm run check:fast` passes

## Comments

2026-12-16: `calculateRankMetrics` takes each Team's Conference and Division and fills the Team Record and both ranks (head-to-head among Teams still tied on steps 1–3, MD5 fixed draw via `node:crypto`, Division leaders seeded first). Fast tests port the DuckDB Team Record and standings scenarios (NE's .500 head-to-head, every step, leader above a 2–0 wild card). The DuckDB agreement test now compares whole rows of both tables on four stored Leagues. Verified: `npm run check:fast` and `node --test test/rank-metrics.test.ts` pass.
