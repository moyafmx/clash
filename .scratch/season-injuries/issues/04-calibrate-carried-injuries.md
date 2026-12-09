# 04: Calibrate carried injuries

**What to build:** Measure carried injuries over seeds 1, 2, 3 (272-Game Seasons) and attach the report to the spec's Comments for the operator to accept or reject. See [spec](../spec.md), "Calibration".

**Blocked by:** 03

**Status:** resolved

- [x] Gate: injuries per Game average 4, within 30%.
- [x] Reported: mean `total_injury_weeks` and the share of 0-Week injuries.
- [x] Reported: Player-Weeks lost per Team per Season.
- [x] Reported: fallback count, Games where an out Player filled a snap, QB, or kick role.
- [x] Reported: how each `sim:calibrate` gate moves against HEAD.
- [x] `sim:sweep` over 10 seeds runs with 0 failures.

## Comments

**2026-12-09, implementation.** Report in the [spec's Comments](../spec.md#comments). Gate met (3.92 injuries per Game over seeds 1 to 3). `sim:sweep --seeds 10`: 2720 Games, 0 failures. Metrics computed by a one-off script, not kept; `sim:calibrate` pairs run at `511bcb7` and `af37b7c`. The operator accepts or rejects the reported metrics.
