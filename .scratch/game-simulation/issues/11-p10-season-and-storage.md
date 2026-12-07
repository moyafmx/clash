# Run a Season and store it (P10)

Status: resolved
Blocked by: 10

Spec: [game simulation plan](../spec.md), section "Run a Season and store it (P10)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06: Resolved by the operator's decision. The Season build, Game Files, League-keyed storage and stats shipped in `57a400b` and were verified as recorded under Progress. Two calibration boxes stay open outside this ticket: onside kicks (+30%) in the spec, and the Player gates in ticket 12. Cleanup commits `4164b49` to `aa4c989` followed, with seeded output byte-identical and `npm run check:fast` passing.

## Progress

Built and verified; the two calibration boxes moved from P9 stay open (onside kicks +30%, Player gates waiting on ticket 12), so the ticket is not resolved.

`npm run sim:season -- --league SIM1 --seed 1` simulates 272 Games in Week order, writes a Game File per Game under `local-only/simulated/SIM1/`, and loads the League into DuckDB from those files with `loadGameFiles` (now production code in `src/league-games.ts`, used by `db:rebuild` too). A Game ID is unique within its League, so each Game takes its Scheduled Game's ID and SIM1 reuses `gm0001` to `gm0272`; the schema, stats SQL, and validation SQL key Games by `(league_id, game_id)`. A re-run with the same seed writes byte-identical files. A full Season stores in about 55 s.

Evidence. `npm run check` 452 tests, 452 passed. `db:validate` passes with DEFAULT and SIM1 stored side by side (272 Games, 544 Team and 28,288 Player stat rows each). `db:rebuild` keeps the 272 legacy Games.
