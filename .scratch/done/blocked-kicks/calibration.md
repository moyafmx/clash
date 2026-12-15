# Blocked Kick calibration

**Decision — proceed with DEFAULT regeneration.** The shared upward bias cleared. Extra points remain the one individual exception worth monitoring.

## Method

Use the 2026 schedule and rosters, DEFAULT settings, capping off, seeds 101 through 120. Each run used the same 20 distinct Seasons. The approved replay reused those seeds after tuning, so it is a paired check rather than an independent sample. Each run completed 5,440 Games in isolation. Game Stats calculation validated every Game. Count only Recorded Events. Group field goals by initial yards to goal plus 17. Count the blocker's assigned defensive slot at adjudication.

At 591a46c, all eight rates exceeded target. Punt blocks (279 vs 210–271) and 40–49 yard blocks (168 vs 116–161) exceeded their 95% prediction intervals. Observed blocks totaled 951 against 826.8 expected. Divide the raw matchup multiplier by their rounded ratio, 1.15, before bounding. This preserves relative matchup effects away from the limits and avoids fitting individual bands. The replay used 591a46c with this correction (blocked-kick.ts Git blob bccf1cc9025b31c1f37dd513127299dd01adae6c).

## Replay

The last column gives equal-tailed 95% binomial prediction intervals for block counts using actual attempts and the [specified NFL targets](spec.md). These are diagnostics since matchup probabilities vary.

| Kick | Attempts | Good | Missed | Blocked | Observed | Target | Expected blocks | 95% range |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Punt | 48,016 | — | — | 235 | 0.489% | 0.50% | 240.1 | 210–271 |
| Extra point | 26,190 | 23,826 | 2,149 | 215 | 0.821% | 0.70% | 183.3 | 157–210 |
| FG 0–19 | 213 | 201 | 11 | 1 | 0.469% | 0.43% | 0.9 | 0–3 |
| FG 20–29 | 4,347 | 4,082 | 247 | 18 | 0.414% | 0.43% | 18.7 | 11–28 |
| FG 30–39 | 5,721 | 5,130 | 487 | 104 | 1.818% | 1.67% | 95.5 | 77–115 |
| FG 40–49 | 6,053 | 4,519 | 1,396 | 138 | 2.280% | 2.33% | 141.0 | 118–164 |
| FG 50–59 | 4,126 | 2,074 | 1,950 | 102 | 2.472% | 2.70% | 111.4 | 91–132 |
| FG 60+ | 450 | 79 | 339 | 32 | 7.111% | 8.82% | 39.7 | 28–52 |

Total 845 vs 830.7 expected. Field goals combined 395 / 20,910 (1.889%). The 60+ NFL reference has only 68 attempts.

Extra points exceeded the individual upper limit by five. The eight-comparison Bonferroni interval is 148–221. As a separate diagnostic, replaying the Formation mix of the previous DEFAULT files with fresh fatigue rolls (seed 11111, no injuries) gave a mean modeled probability of 0.691% across 1,334 extra points. This approximates the workload without generating another Season. With the other seven rates inside their individual intervals and no sustained upward bias in modeled extra-point probability, retain 0.70% and monitor future independent samples.

## Attribution

| Kick | DL | LB | S |
| --- | ---: | ---: | ---: |
| Punt | 60 (25.5%) | 103 (43.8%) | 72 (30.6%) |
| Field goal | 316 | 19 | 60 |
| Extra point | 169 | 16 | 30 |
| Place kicks combined | 485 (79.5%) | 35 (5.7%) | 90 (14.8%) |

The NFL position weights before ability adjustments are 23.8/42.9/33.3% for punts and 73.0/8.5/18.4% for place kicks. The latter favor DL further after height and pass rushing. Isolated weighted picks across all 544 scheduled sides after 1, 5, 9 and 13 normal snaps yielded 77–78% DL. This explains the direction of the difference. Retain the approved ability weights. No PR received credit.
