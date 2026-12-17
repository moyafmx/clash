# Season Export checkpoint
Updated: 2026-12-16

## Scope and approved decisions
Grilled and approved 2026-12-16. Spec: `spec.md`; tickets in `issues/`. Depends on `.scratch/done/rank-metrics-typescript/` (the TypeScript Rank Metric calculation it depends on) is resolved. Term: Season Export in `GLOSSARY.md`. Decision record: `docs/adr/0012-season-export-without-database.md`.

- Command `npm run sim:export -- --league SIM1 [--seed N]`. It simulates the Season in memory (about 5 s) and writes only `local-only/exports/<league>.json`. No DuckDB (neither the file nor the library), no Game Files. The same seed gives the same file.
- It validates every Game with the TypeScript record checks (`src/game-records.ts`, Sideline Stats cross-check) and writes nothing on any failure.
- One JSON file per League. Top level: `league_id`, `season_id`, `seed`, `teams`, `games`, `players`, `weeks`.
  - `teams`: `data/teams.json` as is. `games`: `data/games.json` as is (Scheduled Games, no scores).
  - `players`: Position QB, RB, WR, TE, K only (K includes punters, Detailed Position P; there is no Position P), with Base Ratings removed (keep `player_id`, `player_name`, `team_id`, `age`, `position`, `detailed_position`, `player_unit`).
- `weeks`: an array of 18 `{ week, players, teams, games }`. The three sections are peers, not nested:
  - `players`: `{ player_game_stats, player_injuries }`, sorted by `player_id`, same position filter.
    - Player Game Stats only for snaps ≥ 1.
    - Player Injuries in effect that Week (`injury_week_start ≤ week ≤ injury_week_end`), the row unchanged in each Week.
  - `teams`: `{ team_game_stats, team_rank_metrics, team_rank_metrics_allowed }`, sorted by `team_id`. All 32 Teams have Rank Metric rows; a Team on bye has no Team Game Stats row.
  - `games`: flat rows sorted by `game_id`: `game_id`, `home_team_id`, `home_points`, `home_points_q1`…`q4`, `home_points_ot`, and the same for away, taken from Team Game Stats.
- No `player_sideline_stats` list: Player Game Stats already hold all seven Sideline Stats columns.
- Rows use table snake_case columns, minus `league_id`, `season_id`, `week`. Every column kept, one row per line. Measured about 20 MB (seed 1).
- Tests: fast tests of the export builder on hand-built Games (bye, an Injury spanning Weeks, an injured Player who still plays, the position filter, Game scores). A manual `sim:export` run.

## Working state
Branch main. Everything committed.

## Progress
All three tickets resolved; `npm run sim:export` writes the file (seed 1: 22.2 MB, 5.5 s). Earlier: `calculateRankMetrics` in `src/rank-metrics.ts` returns both Rank Metric tables' rows without DuckDB (`.scratch/done/rank-metrics-typescript/`).

## Next action
None: resolved 2026-12-16.
