# Punt outcomes

Status: resolved

## Agreed scope

Generate all nine documented Punt branches. Add Fair Catch, Punt Outbounds, Punt Downed, Player Outbounds and return fumbles. Support recovery by either Team. A receiving-Team recovery stays within Punt. A kicking-Team recovery starts a continuation Fumble Play. Preserve the existing blocked-punt model and other Play Types.

Use field position, punt distance and Player ratings. Calibrate return frequency, return yards, touchdowns, touchbacks and new outcomes against [nflverse play-by-play](https://nflreadr.nflverse.com/reference/load_pbp.html) for the 2023–2025 regular seasons. All three Parquet files were accessible.

Verify each branch deterministically and compare distributions across 20 seeded seasons (5,440 Games).

## Calibration decisions

Exclude muffed punts. A return fumble requires established possession. Calibrate gross punt distance and the frequency and magnitude of negative return yards within the existing Rulebook limits. Use only existing Player composites for punting power, punting accuracy, return ability and coverage.

Derive probability tables from the NFL sample and embed them in TypeScript. Document the data, derivation and verification results so simulation requires no external dataset.

## Acceptance and regeneration

Exclude penalized and blocked punts and muffs from ordinary punt calibration. Check blocked punts separately. Group by five yards to the opponent’s goal line, pooling sparse adjacent groups. Inspect each group and assess acceptance across all 20 seasons.

Allow ±3 percentage points for common outcome frequencies and negative return frequency, ±4 yards for mean gross punt distance and mean return distance. Use a 95% confidence interval for rare outcomes.

After calibration passes, regenerate the 272 DEFAULT Games and their database records.

Use a temporary punt-specific calibration script. Discard it after verification. Retain the calibrated probabilities, methodology, results and regression tests. Leave sim:calibrate unchanged.

## Comments

- 2026-12-15 — Round 1 approved. Design interview in progress.
- 2026-12-15 — Round 2 approved. Muffs deferred.
- 2026-12-15 — Round 3 approved Q12–14 and Q16 with revised tolerances and regeneration. Q15 declined the shared calibration framework. Keep sim:calibrate unchanged.
- 2026-12-15 — Q15 confirmed. Discard the temporary script after calibration.
- 2026-12-15 — Implemented and verified all nine branches through the Action Generator and Rulebook. [Calibration results](calibration.md) cover 5,440 Games. Regenerated seed 1 DEFAULT with 272 Games, 49,628 Plays and 2,486 Punts. All nine branches appeared. Database validation passed. The pre-commit hook runs npm run check:fast.
- The season sweep exposed a fallback snapper being used at TE. Reserved the top healthy lineman when no center is available per ADR-0010. Added a regression test. During-play fouls are excluded on lost punt return fumbles because the penalty group cannot span the continuation.
