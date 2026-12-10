# 03: Rank Teams in their Division and Conference

**What to build:** Add `division_rank` (1–4) and `conference_rank` (1–16, in seeding order) to `fact_team_rank_metrics`, using the spec's five-step ranking order, in the generated SQL. `db:validate` checks each Division's ranks are exactly 1–4 and each Conference's exactly 1–16. Document the ranking order in METRIC-REFERENCE, the LDM, and the conceptual model. See [spec](../spec.md), "Ranking order".

**Blocked by:** 01, 02

**Status:** resolved

- [x] Tests reach each step: win percentage, point differential per Game, points scored per Game, head-to-head among three tied Teams (one not having met the others), and the MD5 draw.
- [x] A Division leader with a worse record still ranks above every non-leader in its Conference.
- [x] `db:validate` rejects a duplicated or out-of-range rank (tested).
- [x] `npm run check:fast` passes; `db:rebuild`, restoring SIM1, and `db:validate` pass.

## Comments

**2026-12-09, implementation.** The own Rank Metric query gains standings CTEs: win percentage, point differential and points scored per Game, a head-to-head CTE generated once per ranking group (Division; Conference split into Division leaders and the rest), and an MD5 draw over `league_id|season_id|week|team_id`. `row_number()` gives `division_rank` and `conference_rank`, with schema checks 1–4 and 1–16. `db:validate` also checks each Division's and Conference's ranks run 1 to its Team count in the League. METRIC-REFERENCE 0.20, LDM 0.69, conceptual model 0.41.

Assumptions:
- The rank check is "1 to the group's Team count in the League", not literally 1–4 and 1–16, because test Leagues hold partial Divisions. In a full 32-Team League it is exactly 1–4 and 1–16.
- The MD5 input separates its fields with `|`, so different IDs cannot concatenate to the same text.
- Head-to-head is the average result per Game (win 1, tie .5, loss 0) against the tied rivals, which is that Game record's win percentage.

Fixed on the way: ticket 02's `count_if` returned NULL for a Team with no Games yet (custom Seasons), failing `test/season.test.ts`. The counts now use `count(*) FILTER (...)`, and the Team Record test covers a Team with no Games.

Verified: `test/rank-metrics.test.ts` reaches every step (a 16-Team, two-Week League: win percentage, differential, points scored, head-to-head with one Team that met neither rival, and the draw checked against Node's own MD5), a 1–1 Division leader seeded above a 2–0 non-leader, and rejected duplicated or out-of-range ranks. `npm run check:fast` passes; `npm run test:full` passes (471 tests); scratch `db:rebuild` + `db:validate` pass.

