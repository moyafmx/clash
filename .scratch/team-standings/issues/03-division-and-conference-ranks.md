# 03: Rank Teams in their Division and Conference

**What to build:** Add `division_rank` (1–4) and `conference_rank` (1–16, in seeding order) to `fact_team_rank_metrics`, using the spec's five-step ranking order, in the generated SQL. `db:validate` checks each Division's ranks are exactly 1–4 and each Conference's exactly 1–16. Document the ranking order in METRIC-REFERENCE, the LDM, and the conceptual model. See [spec](../spec.md), "Ranking order".

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] Tests reach each step: win percentage, point differential per Game, points scored per Game, head-to-head among three tied Teams (one not having met the others), and the MD5 draw.
- [ ] A Division leader with a worse record still ranks above every non-leader in its Conference.
- [ ] `db:validate` rejects a duplicated or out-of-range rank (tested).
- [ ] `npm run check:fast` passes; `db:rebuild`, restoring SIM1, and `db:validate` pass.

## Comments
