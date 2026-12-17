# 03: Add Team Records, Division Ranks, and Conference Ranks to the TypeScript calculation

**What to build:** The own table's rows from the TypeScript calculation add `games_won`, `games_lost`, `games_tied`, `division_rank`, and `conference_rank`, matching the SQL's standings: win percentage, point differential per Game, points scored per Game, head-to-head among the Teams still tied, then the fixed draw (lowercase hex MD5 of `league_id|season_id|week|team_id`, ascending). Conference Ranks seed Division leaders first. Rows now match the tables column for column, in column order.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Team Records count wins, losses, and ties through the Week
- [ ] Each tie-break step decides a Division Rank in a fast test, head-to-head and the fixed draw included
- [ ] A Division leader is seeded above a wild card with a better Record
- [ ] Head-to-head is .500 for a Team that has met none of the Teams still tied
- [ ] The DuckDB tests require whole rows of both tables to equal the SQL's
- [ ] `npm run check:fast` passes
