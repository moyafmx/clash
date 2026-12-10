# Team Records and Standings

**Status:** resolved

Requested by the operator on 2026-12-09 and settled in a grilling session the same day. Extends [Rank Metrics](../rank-metrics/spec.md). See **Conference**, **Division**, **Team Record**, **Division Rank**, and **Conference Rank** in `GLOSSARY.md`.

## Problem Statement

The goal is to report on every Team every Week. `fact_team_rank_metrics` ranks the tracked statistics, but it has no win-loss-tie record and no place in the Division or Conference, and Teams have no Conference or Division.

## Solution

- Give every Team its NFL Conference and Division.
- Add the Team Record, Division Rank, and Conference Rank to `fact_team_rank_metrics`, calculated in the same generated SQL as the other Rank Metric columns.
- `fact_team_rank_metrics_allowed` is unchanged: an opponents' record has no meaning there.

## Data model

### Teams

`data/teams.json` and `dim_teams` gain two columns, from the NFL's 2026 alignment (nfl.com/standings, read 2026-12-09). The alignment is the same for every Season, including custom ones.

| Column | Values |
| --- | --- |
| `conference` | `AFC` or `NFC` |
| `division` | `NORTH`, `SOUTH`, `EAST`, or `WEST` |

Every (`conference`, `division`) pair has exactly four Teams. Alignment, using Clash Team IDs:

| | EAST | NORTH | SOUTH | WEST |
| --- | --- | --- | --- | --- |
| AFC | BUF, MIA, NE, NYJ | BAL, CIN, CLE, PIT | HOU, IND, JAX, TEN | DEN, KC, LAC, LV |
| NFC | DAL, NYG, PHI, WSH | CHI, DET, GB, MIN | ATL, CAR, NO, TB | ARZ, LAR, SEA, SF |

The `Team` TypeScript type and its row parsing gain both properties.

### `fact_team_rank_metrics` columns

| Column | Rule |
| --- | --- |
| `games_won` | The Team's Games through the Week in which it scored more points than its opponent (NFL Rulebook 11-1-1). |
| `games_lost` | Games in which it scored fewer. |
| `games_tied` | Games with equal points. |
| `division_rank` | 1–4, unique within the Team's Division that Week. |
| `conference_rank` | 1–16, unique within the Team's Conference that Week. |

`games_won + games_lost + games_tied = games_played`. A Team on bye keeps its record, and both ranks are recalculated every Week.

## Ranking order

Both ranks order Teams by these steps, each deciding only the Teams the previous steps left tied:

1. Win percentage, `(games_won + games_tied / 2) / games_played`, highest first. A Team with 0 Games played (custom Seasons only) ranks after every Team that has played.
2. Point differential per Game, `(points scored - points allowed) / games_played`, highest first.
3. Points scored per Game, highest first.
4. Head-to-head: the win percentage in Games through the Week between Teams still tied after steps 1–3, in the same ranking group. A Team that has not played any of them counts as .500. One comparison only; there is no restart.
5. A fixed draw: `md5(league_id || '|' || season_id || '|' || week || '|' || team_id)`, lowest first; the separators keep different IDs from running together. MD5 is a fixed algorithm, so `db:validate` recalculates the same draw on any DuckDB version. Not DuckDB's `hash()`, which may change between versions.

- **Division Rank** ranks the four Teams of each Division.
- **Conference Rank** is in seeding order. The four Division leaders (Division Rank 1) take places 1–4, ordered among themselves; the other twelve take places 5–16, ordered among themselves.

This is a deliberate simplification of the NFL tie-breaking procedures (operator decision, 2026-12-09). There are no common-games, strength-of-victory, or strength-of-schedule steps, and no overall 1–32 rank.

## Validation

`db:validate` already recalculates the table from Team Game Stats, which covers the new columns. It also checks that, for each League, Season, and Week, every Division's ranks are exactly 1–4 and every Conference's exactly 1–16, and that `games_won + games_lost + games_tied = games_played`.

## Documentation

- `docs/design/METRIC-REFERENCE.md`: the Team Record and the ranking order.
- `docs/design/LOGICAL-DATA-MODEL.md`: the `dim_teams` columns and the new `fact_team_rank_metrics` columns.
- `docs/design/CONCEPTUAL-MODEL.md`: Conference and Division on Team, and the Record and ranks on Rank Metric.
- No ADR: everything stays in the generated SQL.
