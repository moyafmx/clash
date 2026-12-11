# Record Snap Counts and derive snaps and Games played

Status: resolved

Source: grilling session of 2026-12-11. A first design, one row per Play and Player (about a million rows a Season), was reverted as too slow; this one stores one row per Player per Game.

## Decisions

- A Snap Count is the number of actions played out in a Game, kickoffs and onside kicks included, on which a Player was among the Players on Field. An action stopped by a foul before the snap does not count; an action counts once however many Plays it records.
- `fact_player_snaps` is a source table with one row per Player with at least one snap in a Game: `game_id, league_id, season_id, player_id`, `team_id`, and `snaps`. Game Files carry the same rows in `snaps`. No split by side; a breakdown may be requested later.
- `fact_player_game_stats.snaps` is the Snap Count, defaulting to 0 without a row. `games_played` is 1 exactly when `snaps` is above 0, the NFL's rule; the stat-or-foul proxy is gone. No Team or Rank Metric snaps.
- The Game check requires each Team's Snap Counts to add up to 11 per Play that starts with a Snap, kickoff, or onside kick, no count above that number, each Player once, on his own Team. Every Game's records carry Snap Counts, test fixtures included: their 11 Players per Team take every action.
- `sim:calibrate` reports offensive snaps per Team per Game, counted from Plays, against the NFL range 60–70, without gating.
- League DEFAULT is a simulated Season, seed 1, the first seed with a Game tied after regulation (10 of them). The legacy Game Files were deleted with no backup and no ADR.

## Comments

Implemented 2026-12-11. `npm run check:fast` passes (344 tests). DEFAULT was rebuilt from the seed-1 simulation: 272 Games and 22,769 Snap Count rows stored in 44.7 s (baseline 45 s), the SQL stats agreeing with the TypeScript calculation on every Game, and `npm run db:validate` passing in 20 s. Offensive snaps average 67.0 per Team per Game. The DuckDB tier (`npm run check`) was not run.
