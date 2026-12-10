# Rank Metrics

**Status:** resolved

Requested by the operator on 2026-12-09, settled in a grilling session the same day. See **Rank Metric** in `GLOSSARY.md`.

## Problem Statement

Team Game Stats describe one Game. There is no way to see where a Team stands among the League's Teams in a commonly tracked metric as the Season goes on, for itself and for what it allows.

## Solution

Two derived tables rank every Team, every Week, on 22 tracked metrics: `fact_team_rank_metrics` (the Team's own values) and `fact_team_rank_metrics_allowed` (its opponents' values in the same Games). They are built from `fact_team_game_stats` for every League, DEFAULT included.

## Data model

Both tables have the same columns. They are wide (ADR 0001): one row per Team per Week.

| Column | Rule |
| --- | --- |
| `league_id`, `season_id`, `week`, `team_id` | Key. |
| `games_played` | The Team's Games through `week`. |
| `{m}_total` | Sum of metric *m* over those Games. In the Allowed table, the sum of the opponents' *m* in those Games. |
| `{m}_per_game` | `{m}_total / games_played`, stored unrounded. |
| `{m}_total_rank` | The Team's rank among the League's Teams that Week, by `{m}_total`. |
| `{m}_per_game_rank` | The same, by `{m}_per_game`, ranked on the unrounded value. |

- **Weeks.** A Week has rows only once every Scheduled Game of that Week is stored in the League. Rows then exist for every Team.
- **Bye.** A Team on bye keeps its previous Week's totals and `games_played`, and is still ranked. NFL schedules have no bye before Week 5, so `games_played` is at least 1.
- **Rank direction.** Rank 1 = best. Each Allowed metric ranks the opposite way to the Team's own (see the table below).
- **Ties.** Tied Teams share the rank and the next rank is skipped (1, 2, 2, 4).
- **Rebuild.** Whenever a League's Games are stored or replaced, both tables are rebuilt in full for that League.

## Metrics

| Metric *m* | Built from Team Game Stats | Own: rank 1 = | Allowed: rank 1 = |
| --- | --- | --- | --- |
| `points` | `points` | most | fewest |
| `total_yards` | `total_yards` | most | fewest |
| `pass_yards` | `pass_yards` (gross: sack yards not subtracted) | most | fewest |
| `sacked_yards` | `sacked_yards` (yards the Team's passers lost to sacks; added by ticket 04, 2026-12-09) | fewest | most |
| `rush_yards` | `rush_yards` | most | fewest |
| `pass_attempts` | `pass_attempts` | most | fewest |
| `rush_attempts` | `rush_attempts` | most | fewest |
| `pass_touchdowns` | `pass_touchdowns` | most | fewest |
| `rush_touchdowns` | `rush_touchdowns` | most | fewest |
| `first_downs` | `first_downs` | most | fewest |
| `third_down_conversions` | `third_down_conversions` | most | fewest |
| `interceptions_thrown` | `interceptions_thrown` | fewest | most |
| `fumbles_lost` | `fumbles_lost` | fewest | most |
| `sacks` | `sacks` (made by the Team's defense) | most | fewest |
| `penalties` | `penalties` | fewest | most |
| `penalty_yards` | `penalty_yards` | fewest | most |
| `time_of_possession` | `time_of_possession` | most | fewest |
| `return_yards` | `kick_return_yards + punt_return_yards` | most | fewest |
| `defense_touchdowns` | Return touchdowns of all 5 kinds: kick, punt, interception, fumble, field goal | most | fewest |
| `two_point_conversions_made` | `two_point_made` | most | fewest |
| `field_goals_attempted` | Sum of `fg_attempts_*` across the distance groups | most | fewest |
| `field_goals_made` | Sum of `fg_made_*` across the distance groups | most | fewest |

Notes:

- `defense_touchdowns` also counts special-teams return touchdowns (kick, punt, field goal); the NFL calls the same total "non-offensive touchdowns". Operator's name choice.
- Net passing yards get no columns: they are `pass_yards` minus `sacked_yards` (operator decision, 2026-12-09).
- The attempt metrics (`pass_attempts`, `rush_attempts`, `field_goals_attempted`) rank by volume: most = 1.
- Rates (completion %, third-down %, yards per play) are out of scope: a cumulative total does not fit a ratio.

## Out of scope

- Reporting beyond the tables: no CLI output or `sim:season` summary.
- Updating one Week at a time.
- Ranking any metric not listed above.

## Validation

`db:validate` recomputes both tables from `fact_team_game_stats` and checks they match. It also checks that ranks fall within 1..N, where N is the League's Team count, and that only complete Weeks have rows.

## Documentation

- `docs/design/METRIC-REFERENCE.md`: the 22 metrics, how each is built, which way it ranks, and the `defense_touchdowns` naming note.
- `docs/design/LOGICAL-DATA-MODEL.md`: the two tables.
- `docs/design/CONCEPTUAL-MODEL.md`: Rank Metric.
- No ADR: the wide shape follows ADR 0001.
