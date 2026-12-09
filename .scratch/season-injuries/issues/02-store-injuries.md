# 02: Store injuries in fact_injury_players

**What to build:** Each simulated injury is stored as a row of `fact_injury_players`, one per `injury` Event, with its Weeks out. The drawn length becomes Weeks out instead of Games missed (same draw, a bye Week counts toward recovery). Rows travel in each simulated Game File's `injuries` array; the loader inserts them and replacing a League replaces them. League DEFAULT loads as it is, with no rows. Injuries are not yet carried: Players are healthy again next Game. See [spec](../spec.md), "Data model", "Storage", and "Validation" checks 1 to 4.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `fact_injury_players` is in the schema and LDM with the spec's columns, key (`league_id`, `game_id`, `play_id`), and references to `dim_games` and `dim_players`.
- [x] Weeks out: `injury_week_start` is the Game's Week, `injury_week_end` is start plus Weeks out (not capped at 18), `total_injury_weeks` is their difference, 0 allowed.
- [x] `sim:season` writes one row per injury Event into the Game Files; `db:rebuild` reproduces the rows from them.
- [x] DEFAULT's Game Files load unchanged, with no rows.
- [x] `db:validate` checks 1 to 4 pass on DEFAULT and on a simulated League.
- [x] `npm run check:fast` passes.

## Comments

**2026-12-09, implementation.** `PlayerInjury` (`src/football-entities/injury.ts`) is the row; `simulateGame` returns one per injury Event, with the drawn length now Weeks out (`weeksOut`). `toGameFile(records, injuries)` writes the optional `injuries` array; Game Files without it (DEFAULT) read with none. The loader inserts `fact_injury_players` and a League replace deletes it first. The schema enforces checks 2 to 4 with keys: the Week through `dim_games (…, week)`, the Team through `dim_players (season_id, player_id, team_id)`, and end = start + total with a CHECK; `sql/validation/validate-injuries.sql` does check 1 (every row has its Event). `sim:season` writes the rows.

Verified: `check:fast` (459 tests), the DuckDB tests in `season`, `game-records`, `statistics-representation`, `standalone-sql-schema`, `season-and-league`; `db:rebuild`, `sim:season --league SIM1 --seed 1` (1085 rows for 1085 injury Events, loaded from the Game Files), `db:validate`. Note: `db:rebuild` reloads DEFAULT only and drops other Leagues, so "rebuild reproduces the rows" is verified through the Game File loader that `sim:season` and `db:rebuild` share.
