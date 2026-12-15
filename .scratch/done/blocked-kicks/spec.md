# Simulate Blocked Kicks

Status: resolved

Reviewed and approved. After implementation, calibrate over **20 Seasons only** in isolation. Regenerate existing Game Files **only after calibration passes**.

## Scope

Generate blocked punts, field goals and extra points. Reuse the [Blocked Kick definition](../../../GLOSSARY.md#L302), [Play Types](../../../docs/design/PLAY-TYPES.md#L300) and [Action Generator and Rulebook responsibilities](../../../docs/adr/0007-action-generator-and-rulebook-split.md). Keep Play Sheet decisions and makeChance unchanged. No new ratings, Event types, storage or metrics. The existing defensive metrics are prerequisites.

### Previously approved defensive statistics

The prerequisite adds the nonnegative xp_blocked count to fact_player_game_stats and fact_team_game_stats and their TypeScript and JSON representations. The fg_blocked and punts_blocked columns retain their shape. The Player and Team calculation queries and kicking example credit all three to the blocker and defending Team. No additional tables, views, macros or functions.

## Evidence and targets

Use [nflverse play-by-play](https://github.com/nflverse/nflverse-data/releases/tag/pbp) and [season rosters](https://github.com/nflverse/nflverse-data/releases/tag/rosters) for the 2021–2025 regular seasons. Filter season_type = REG and the corresponding attempt flag = 1. Include blocks in attempts. Count punt_blocked = 1 or a kick result of blocked. Use kick_distance for field goals.

| Kick | Blocks / attempts | Baseline per attempt |
| --- | ---: | ---: |
| Punt | 51 / 10,520 | 0.50% |
| Extra point | 43 / 6,116 | 0.70% |
| Field goal, 0–19 yards | 0 / 12 | 0.43% |
| 20–29 | 5 / 1,162 | 0.43% |
| 30–39 | 25 / 1,497 | 1.67% |
| 40–49 | 35 / 1,500 | 2.33% |
| 50–59 | 30 / 1,113 | 2.70% |
| 60+ | 6 / 68 | 8.82% |

Use actual field-goal distance (yards to goal + 17) before kicker adjustments. Pool the shortest two bands for estimation. Treat 60+ as provisional given six blocks. The observed overall 101 / 5,352 (1.89%) is a cross-check. Prioritize each band's rate when Clash attempts a different mix of distances.

## Players on Field

| Kick | Protectors | Eligible blocking slots |
| --- | --- | --- |
| Punt | 7 OL, 1 RB | 3 DL, 4 LB, 3 S |
| Field goal or extra point | 9 OL | 6 DL, 3 LB, 2 S |

Change punt defense from 6 DL and 4 S to the listed slots plus 1 PR. Exclude the PR from blocking and exclude gunners, holder, punter and kicker from protection. Use assigned slots. Do not add offensive specialist slots on defense.

## Block probability

Use named Action Generator constants for baselines, slope and bounds. Apply existing fatigue adjustments once. Compare mean passRushing across eligible defenders with mean passBlocking across protectors, both on a 0–1 scale. Center each unit on its corresponding League average for that Formation.

    advantage = (rush − leagueRush) − (protection − leagueProtection)
    multiplier = clamp(2 ^ (5 × advantage) / 1.15, 0.5, 2)
    block = baseline × multiplier

The approved calibration replay uses a shared adjustment of 1.15 based on the initial excess across all kick types. Equal centered units give 0.87×. An advantage of 0.20 gives 1.74×. The limits apply at approximately −0.160 and +0.240. Target the listed League rates after matchup effects. Exclude kicker and punter ratings from this calculation.

For punts, draw for a block before ordinary punt outcomes. For place kicks, let make be the existing makeChance. Expose one boolean simulation option, capBlockedKickProbability, default false, for both field goals and extra points.

    blocked = capBlockedKickProbability ? min(block, 1 − make) : block
    good = min(make, 1 − blocked)
    missed = max(0, 1 − good − blocked)

Draw one mutually exclusive result. Blocks consume misses first. With 99.5% make and 2% block, uncapped gives 98% good and 2% blocked. Capped gives 99.5% good and 0.5% blocked. Both give zero ordinary misses.

## Selecting the blocker

Join blocked_player_id to gsis_id by season and defending Team. For traded Players use the same-season Player ID when the Team differs. Map DB to S. Pool field goals and extra points. Exclude ineligible positions and normalize the remaining counts.

| Kick | DL | LB | DB | Excluded |
| --- | ---: | ---: | ---: | --- |
| Punt | 10 | 18 | 14 | 3 RB, 3 TE, 3 WR |
| Field goal | 77 | 7 | 15 | 2 OL |
| Extra point | 26 | 5 | 11 | 1 OL |

For each eligible Player, use the position's share divided by its slot count. Multiply by fatigue-adjusted ability and sample proportionally using seeded randomness. Punt shares are 10/42, 18/42, 14/42. Place-kick shares are 103/141, 12/141, 26/141. Measure resulting position shares because abilities can shift them.

- Punt ability = 0.60 × passRushing + 0.40 × speed.
- Place-kick ability = 0.60 × passRushing + 0.40 × (hgt / 100).

## Events and Clock

Each sequence starts with snap. The kick Event carries movement. The block Event names the kicker or punter as Main Player and defender as Related Player with defending Team, null Event Yards and kicking Team possession.

| Events after snap | Kick Event Yards | Seconds |
| --- | --- | --- |
| punt → puntBlocked → possessionChange | −15 | 2–4 |
| fieldGoalKick → fieldGoalBlocked → possessionChange | −7 | 2–3 |
| extraPointKick → extraPointBlocked | null | 0 |

Limit backward movement to the kicking Team's 1-yard line, including zero movement there. Both possessionChange Players are null. Respect remaining Clock time. No recoveries, returns or safeties after blocks. Apply existing penalty and cancellation rules. Only Recorded blocks credit the defender and defending Team with puntsBlocked, fgBlocked or xpBlocked. Preserve attempts and signed punt yards.

## Acceptance and rollout

1. Test all three sequences, blocker eligibility and credit, revised Formation, yardage at and near the 1, expiring Clock, cancelled actions, both cap settings, probability boundaries and deterministic replay. Existing seeds may generate different Games after the change. Run npm run check:fast.
2. Simulate 20 distinct seeded Seasons (5,440 Games for the current schedule) in isolation. Keep existing Game Files and the live database untouched. Record seeds, configuration and revision. Validate every Game.
3. Report Recorded attempts, blocks, expected and observed rates by kick and distance band, positional shares, and separate good, missed and blocked outcomes. Check for systematic bias after ratings and fatigue. Show uncertainty for rare outcomes. Document calibration results before replacing data.
4. After successful calibration, regenerate existing Game Files for their original League and schedule. Preserve a recoverable copy before replacement. Verify Game counts, record validation, defensive credits and corresponding stored statistics. Preserve unrelated Leagues. A failed calibration leaves existing files untouched.

## Calibration conventions

- Use fixed League reference means computed from rested first-choice units by Formation, shared across Games. If all eligible ability weights are zero, fall back to position shares.
- For calibration, compare block counts with 95% binomial prediction intervals using actual attempts and target rates. Review isolated deviations across multiple bands for sampling noise. Hold regeneration while material discrepancies remain unexplained.

## Comments

All five tickets completed. [Calibration results](calibration.md) cover the initial run and approved replay. DEFAULT was replaced only after the calibration decision. Stored credit and schedule verification passed.
