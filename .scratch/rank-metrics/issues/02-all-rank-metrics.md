# 02: Rank all 21 metrics

**What to build:** Extend both tables to the 20 remaining metrics in the spec's Metrics table, each with its source (including the composite `return_yards`, `defense_touchdowns`, `field_goals_attempted`, `field_goals_made`) and its rank direction, own and Allowed. Document the metrics in `docs/design/METRIC-REFERENCE.md`, including the `defense_touchdowns` naming note. See [spec](../spec.md), "Metrics".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Every metric in the spec has `_total`, `_per_game`, `_total_rank`, `_per_game_rank` in both tables and the LDM.
- [ ] Composite sources and rank directions match the spec; tests cover each composite and a fewest-is-best metric.
- [ ] METRIC-REFERENCE lists the 21 metrics, their sources and directions.
- [ ] `npm run check:fast` passes.

## Comments
