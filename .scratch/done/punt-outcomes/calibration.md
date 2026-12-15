# Punt calibration

## Reproducing the reference sample

Use the [nflverse play-by-play releases](https://github.com/nflverse/nflverse-data/releases/tag/pbp) for 2023, 2024 and 2025. Pool regular-season rows with `punt_attempt = 1` and `play_type = 'punt'` (6,242). For the block rate exclude penalties and muffs on both sides (27 NFL blocks in 5,595 punts). For ordinary punts require `penalty = 0`, `punt_blocked = 0` and no case-insensitive “muff” in the description (5,568). This text filter is a proxy for muffs.

Classify by the first true indicator in order of touchback, punt_fair_catch, punt_downed and punt_out_of_bounds. The remaining 2,229 rows all name a returner. Group by yardline_100 rounded down to five yards, pooling below 50 and from 85 onward. Each outcome's weight is its count in the group. Record mean and sample standard deviation of kick_distance to one decimal per outcome. Sample distance conditional on outcome so long kicks and returns remain associated. Touchbacks end at the goal line.

## Simulation assumptions

The first pilot returned about 36% of clean punts. Return fouls disproportionately remove returns from the sample. Multiply return weights by 1.2 before normalization. Center accuracy at 0.55 (mean roster punter accuracy 0.549) and shift downed and touchback weights in opposite directions. Each 0.1 of power above 0.7 adds 1.5 yards before field limits. These rating effects are modeling choices.

Separate 28 touchdowns, 72 losses and 156 zero-yard returns. Sample loss magnitudes by observed count. For the other 1,973 returns use discrete quantiles of return_yards at 2.5%, 7.5%, …, 97.5%. This approximation compresses the longest non-scoring returns. Shift gain yards and touchdown odds using returner rushing relative to average kicking Team tackling, centered at a 0.30 advantage. Cap losses at the receiving 1.

Among 2,201 non-scoring returns, 38 fumbled, 15 lost. Scale fumble probability by 1.7 minus ball security. Among non-fumbling, non-scoring returns, 510 went out of bounds. A lost return fumble starts a continuation Play. The Play Sheet skips during-play fouls on that path because penalty groups cannot span both Plays. Before-snap fouls remain possible.

## Verification

Run simulateSeason with the 2026 rosters and schedule, seeds 1–20, carrying injuries within each season. Exclude flagged punts and count blocks separately. Join continuation Fumble Plays back to their Punt for the return-fumble rates. Count touchdowns and out-of-bounds endings on the Punt Play. Compare pooled rates against the NFL sample using two-sided 95% Wilson confidence intervals for rare outcomes.

All 5,440 Games completed. Seeds overlap the pilot runs. The figures measure calibration on this schedule. The 44,515 unflagged punts included 222 blocks. Ordinary outcomes use 44,293 simulated punts and 5,568 reference punts. Return metrics use 17,552 simulated and 2,229 reference returns. Terminal return events include own recoveries. All aggregate gates passed.

| Outcome | NFL | Clash | Acceptance |
|---|---:|---:|---:|
| Return | 40.03% | 39.63% | ±3 pp |
| Fair Catch | 29.31% | 29.06% | ±3 pp |
| Punt Downed | 12.00% | 12.42% | ±3 pp |
| Punt Outbounds | 10.69% | 10.54% | ±3 pp |
| Touchback | 7.97% | 8.36% | ±3 pp |
| Gross yards | 47.3 | 46.87 | ±4 |
| Return yards | 10.88 | 10.00 | ±4 |
| Negative returns | 3.23% | 3.08% | ±3 pp |
| Mean loss in yards | 2.26 | 2.34 | diagnostic |
| Player Outbounds on return | 22.93% | 23.18% | ±3 pp |
| Return touchdown | 1.26% | 1.08% | 0.87–1.81% |
| Return fumble | 1.70% | 2.12% | 1.24–2.33% |
| Lost per return | 0.67% | 0.95% | 0.41–1.11% |
| Own recovery per return | 1.03% | 1.17% | 0.69–1.54% |
| Block, separate check | 0.48% | 0.50% | 0.33–0.70% |

### Field position diagnostics

| Yards to goal | Simulated punts | Gross yards NFL / Clash | Return % NFL / Clash |
|---|---:|---:|---:|
| <50 | 7,927 | 36.9 / 36.2 | 6.3 / 6.6 |
| 50–54 | 3,862 | 43.2 / 43.1 | 13.6 / 14.9 |
| 55–59 | 4,129 | 45.8 / 46.0 | 24.6 / 25.7 |
| 60–64 | 5,882 | 49.2 / 49.3 | 39.3 / 40.5 |
| 65–69 | 5,762 | 50.2 / 50.4 | 45.9 / 47.2 |
| 70–74 | 5,327 | 50.5 / 50.9 | 56.7 / 57.5 |
| 75–79 | 4,379 | 50.8 / 50.9 | 60.6 / 61.5 |
| 80–84 | 3,194 | 50.8 / 51.0 | 61.0 / 63.2 |
| 85+ | 3,831 | 51.1 / 51.2 | 65.6 / 65.8 |
