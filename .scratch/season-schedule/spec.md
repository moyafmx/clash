# Load the 2026 Season schedule

**Status:** resolved

## Problem Statement

Games now record their Season and Week, but no Games are stored: `dim_games` has no JSON rows and the database rebuild does not load any. The simulation needs the 2026 regular-season schedule as Games.

## Solution

Load the 2026 regular-season schedule as Games in Season `2026`, Weeks 1 to 18, with JSON rows loaded by the database rebuild in the same way as Teams and Players.

## Open questions

- **Source of the schedule.** Not decided. `database/2026-nfl-simplified-league.json` has a `schedule` of 272 games over 18 `day` values, but it is one candidate source, not the chosen one.
- Whether `dim_games` becomes a fixed dimension table loaded only from its JSON rows, like `dim_teams` and `dim_players`.
- How Game IDs are assigned to the loaded Games.

## Acceptance

- Every loaded Game passes `parseGame`, and the full set passes `checkOneGamePerTeamPerWeek`.
- Every Game refers to existing Teams and loads into DuckDB with the schema's constraints.

## Out of scope

- Playoff Games and Season phases.
- Giving Players a Season.

## Comments

2026/11/26: The project owner supplied the schedule (272 games, `awayTid`/`homeTid`/`week`) and a screenshot of the real 2026 Week 1 to map numeric team IDs. The IDs map to Team IDs through the `abbrev` of each team in `database/2026-nfl-simplified-league.json`; all 16 Week 1 games match the screenshot, and the supplied schedule is identical to that file's `schedule`. Answers to the open questions: Game IDs are `gm0001` to `gm0272` in the supplied order (by Week, then home team), and `dim_games` is a fixed dimension table loaded by the rebuild from `data/games.json`. Verified with `npm run check` (seeded Games parse, pass `checkOneGamePerTeamPerWeek`, round-trip through DuckDB, and give every Team 17 Games and one bye) and `npm run db:rebuild`.
