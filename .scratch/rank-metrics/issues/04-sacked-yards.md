# 04: Rank sack yards, so net passing yards can be derived

**What to build:** Make the passing-yards breakdown visible in Rank Metrics. Today the `pass_yards` Rank Metric is gross (operator decision, 2026-12-09), but Team Game Stats also hold `sacked_yards` and `net_pass_yards = pass_yards - sacked_yards`, and `total_yards = net_pass_yards + rush_yards` (see [Metric Reference](../../../docs/design/METRIC-REFERENCE.md), "Derived Team metrics"). So a Team's `pass_yards_total + rush_yards_total` is larger than its `total_yards_total` by its sack yards, and no Rank Metric shows the difference.

Add one Rank Metric, built like the other 21 (own and Allowed, total and per Game, both ranks):

| Rank Metric | Team Game Stats source | Own: rank 1 = | Allowed: rank 1 = |
| --- | --- | --- | --- |
| `sacked_yards` | `sacked_yards` (yards the Team's passers lost to sacks) | fewest | most |

`pass_yards` stays gross. Net passing yards get no columns (operator decision, 2026-12-09): they are `pass_yards_total - sacked_yards_total`.

**Blocked by:** None (can start immediately)

**Status:** resolved

## Acceptance

- [x] `sacked_yards` is in `RANK_METRICS`, the generated SQL, both tables, and METRIC-REFERENCE's Rank Metrics table; the spec's Metrics table lists it (22 metrics).
- [x] No `net_pass_yards` columns in either table.
- [x] A test checks `sacked_yards_total` against stored `sacked_yards`, and that own `sacked_yards` ranks fewest first and Allowed most first.
- [x] `npm run check:fast` passes; `db:rebuild`, `sim:season -- --league SIM1 --seed 1`, and `db:validate` pass.

## Comments

**2026-12-09, implementation.** `sacked_yards` added to `RANK_METRICS` after `pass_yards` (fewest first own, most first Allowed); SQL and both tables regenerated. The column test pins the exact 22-metric list, so a `net_pass_yards` column fails it. Spec and METRIC-REFERENCE 0.18 list 22 metrics and note net passing yards are `pass_yards - sacked_yards`.

Verified: `npm run check:fast` passes; rank and audit DB tests pass (61 + 9). Local database: `db:rebuild`, `sim:season -- --league SIM1 --seed 1`, and `db:validate` pass; at Week 18, `pass_yards_total - sacked_yards_total` equals the summed `net_pass_yards` for every Team in DEFAULT and SIM1.

