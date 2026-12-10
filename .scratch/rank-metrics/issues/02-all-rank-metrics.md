# 02: Rank all 21 metrics

**What to build:** Extend both tables to the 20 remaining metrics in the spec's Metrics table, each with its source (including the composite `return_yards`, `defense_touchdowns`, `field_goals_attempted`, `field_goals_made`) and its rank direction, own and Allowed. Document the metrics in `docs/design/METRIC-REFERENCE.md`, including the `defense_touchdowns` naming note. See [spec](../spec.md), "Metrics".

**Blocked by:** 01

**Status:** resolved

- [x] Every metric in the spec has `_total`, `_per_game`, `_total_rank`, `_per_game_rank` in both tables and the LDM.
- [x] Composite sources and rank directions match the spec; tests cover each composite and a fewest-is-best metric.
- [x] METRIC-REFERENCE lists the 21 metrics, their sources and directions.
- [x] `npm run check:fast` passes.

## Comments

**2026-12-09, implementation.** `RANK_METRICS` lists the 21 metrics with their sources and directions; the SQL and both tables are regenerated (84 metric columns each). METRIC-REFERENCE 0.17 adds a Rank Metrics section with the `defense_touchdowns` naming note. Tests check both tables' columns against the spec's list, the composite sums, gross `pass_yards`, and a fewest-is-best metric own and Allowed.

Assumptions: `time_of_possession` stays in seconds; `sacks` is sacks made by the defense, so Allowed `sacks` is the sacks the Team's quarterbacks took.

Verified: `npm run check:fast` passes (465 tests, 0 failures); rank DB tests pass; `db:rebuild` + `db:validate` on a scratch copy pass.
