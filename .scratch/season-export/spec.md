# Season Export

Status: ready-for-agent

Source: grilling session of 2026-12-16 (decisions in `.scratch/season-export/state.md`). Decision record: `docs/adr/0012-season-export-without-database.md`. Prerequisite, resolved: `.scratch/done/rank-metrics-typescript/spec.md`. Terms: Season Export, Player Game Stats, Sideline Stats, Player Injury, Team Game Stats, Rank Metric, Team Record, Division Rank, Conference Rank, Scheduled Game, Week, Position, Detailed Position, Base Ratings in `GLOSSARY.md`.

## Problem Statement

A simulated Season exists only as Game Files and DuckDB rows spread over many tables. Telling a League's Season as a weekly story, for Players, Teams, and Games, means joining those tables by hand, and the data depends on a local database that gets rebuilt. There is no single portable file that holds one League's Season organized by Week.

## Solution

`npm run sim:export -- --league SIM1 [--seed N]` simulates the Season in memory and writes one JSON file, `local-only/exports/<league>.json`. It needs no database: no DuckDB file, no DuckDB library, and no Game Files. Every Game is validated with the TypeScript record checks first; if any Game fails, nothing is written. The same League and seed always write the same file.

## File shape

Top level: `league_id`, `season_id`, `seed`, `teams`, `games`, `players`, `weeks`.

- `teams`: `data/teams.json` as is.
- `games`: `data/games.json` as is (Scheduled Games, without scores).
- `players`: the Players whose Position is QB, RB, WR, TE, or K, with Base Ratings removed: `player_id`, `player_name`, `team_id`, `age`, `position`, `detailed_position`, `player_unit`. Position K includes punters (Detailed Position P); there is no Position P.
- `weeks`: 18 objects `{ week, players, teams, games }`, in Week order. The three sections are peers; none nests in another.
  - `players`: `{ player_game_stats, player_injuries }`, each sorted by `player_id`, with the same Position filter.
    - `player_game_stats`: rows for Players with at least one snap that Week. They already hold all seven Sideline Stats columns, so there is no separate Sideline Stats list.
    - `player_injuries`: the Player Injuries in effect that Week, from the Week the Injury happens through the last Week its Player is out (`injury_week_start ≤ week ≤ injury_week_end`). The row is repeated unchanged in each such Week.
  - `teams`: `{ team_game_stats, team_rank_metrics, team_rank_metrics_allowed }`, each sorted by `team_id`. Team Game Stats count every Player, filtered or not. A Team on bye has no Team Game Stats row. All 32 Teams have both Rank Metric rows every Week.
  - `games`: one flat row per Game, sorted by `game_id`: `game_id`, `home_team_id`, `home_points`, `home_points_q1` to `home_points_q4`, `home_points_ot`, then the same for away, taken from each Team's Team Game Stats.
- Rows use the tables' snake_case columns minus `league_id`, `season_id`, and `week`, which the file and Week already give. Every other column is kept.
- One row per line, so the file reads and diffs line by line. About 20 MB for seed 1.

## User Stories

1. As a League analyst, I want one file holding a League's whole Season, so that I can tell its story without a database.
2. As a League analyst, I want the Season organized by Week, with Players, Teams, and Games as peers in each Week, so that I can read what happened week by week.
3. As a League analyst, I want each Week's Player Game Stats for the Players who took a snap, so that every Player line in a Week is a Player who played.
4. As a League analyst, I want each Week to list the Player Injuries in effect, so that I can explain why a Player didn't play that Week.
5. As a League analyst, I want an injured Player who still plays (a hurt quarterback or kicker kept on the Depth Chart) to appear in both lists, so that the story shows both facts.
6. As a League analyst, I want only QB, RB, WR, TE, and K Players, punters included, so that the file stays small and focused on skill Players.
7. As a League analyst, I want Team Game Stats to count every Player, so that Team totals stay true despite the Player filter.
8. As a League analyst, I want every Team's Rank Metrics, Allowed Rank Metrics, Team Record, Division Rank, and Conference Rank each Week, byes included, so that I can follow the standings.
9. As a League analyst, I want each Game's final score and score by quarter, so that I can tell how each Game unfolded.
10. As a League analyst, I want the Teams, Scheduled Games, and Players without Base Ratings at the top, so that the file stands alone.
11. As the maintainer, I want the export to load no DuckDB and read no Game Files, so that it doesn't depend on a local database (ADR 0012).
12. As the maintainer, I want every Game validated before anything is written, so that a bad Game never yields a partial file.
13. As the maintainer, I want the same League and seed to write the same file, so that exports are reproducible.

## Implementation Decisions

- A pure builder turns one League's simulated Games (records plus Game Stats), Season data, League ID, and seed into the export object. A thin command simulates, builds, and writes. Fast tests target the builder.
- Rank Metric rows come from `calculateRankMetrics`; rows are reshaped by dropping `league_id`, `season_id`, and `week`.
- Rows come from the existing row mappers (Player Game Stats, Team Game Stats, Player Injury), so columns and order match the tables.
- The command writes to `local-only/exports/`, which is gitignored, and prints the path, Game count, size, and time.

## Testing Decisions

- Fast tests of the builder on hand-built Games: a bye; an Injury spanning Weeks, including past the last Week; an injured Player who still plays; the Position filter, punters included; Game scores by quarter and in overtime; the column drop; row sorting; Teams with Rank Metric rows on bye.
- A fast test that the builder and the command's modules load without DuckDB.
- A manual `sim:export` run on seed 1, reporting size and time, and running twice to confirm the same bytes.

## Out of Scope

- Reading or writing the database or Game Files.
- Positions other than QB, RB, WR, TE, and K.
- Any format but one JSON file per League.
- Several Seasons or Leagues in one file.
