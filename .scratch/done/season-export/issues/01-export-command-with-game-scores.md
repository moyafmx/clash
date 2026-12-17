# 01: The command writes a validated export with Games and scores

**What to build:** `npm run sim:export -- --league SIM1 [--seed N]` simulates the Season in memory and validates every Game with the TypeScript record checks. If any Game fails, it writes nothing. Otherwise it writes `local-only/exports/<league>.json` with the top level (`league_id`, `season_id`, `seed`, `teams`, `games`, `players`) and all 18 `weeks`. In this ticket each Week holds only its `games` rows: the final score and score by quarter and overtime. It uses no DuckDB and no Game Files. See `.scratch/done/season-export/spec.md`, "File shape".

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `teams` and `games` copy the League's Teams and Scheduled Games as is.
- [x] `players` holds only Players with Position QB, RB, WR, TE, or K (punters included), without Base Ratings.
- [x] `weeks` is 18 objects in Week order. Each Week's `games` has one flat row per Game, sorted by `game_id`, with home then away `*_points`, `*_points_q1` to `*_points_q4`, and `*_points_ot`, taken from Team Game Stats.
- [x] A pure builder makes the export object. Fast tests on hand-built Games cover the scores, an overtime Game, and the Position filter.
- [x] A fast test shows that the builder and the command load without `@duckdb/node-api`.
- [x] One row per line in the file. The command prints the path, the Game count, the size, and the time taken.
- [x] A failing Game makes the command exit non-zero and write no file.
- [x] The AGENTS.md module table and `package.json` are updated. `npm run check:fast` and `check:docs` pass.
- [x] A manual run on seed 1, done twice, writes identical bytes.

## Comments

Done: `npm run sim:export` and the pure builder `buildSeasonExport` with `seasonExportJson` (one row per line). Fast tests cover the top-level sections, Position filter (punters kept, left tackles dropped), Game scores with overtime, the file layout, and no DuckDB import. Seed 1: 272 Games, 22.2 MB, 5.5 s; two runs gave identical bytes (sha256). A Game failing the record checks throws inside the simulation before the write. `npm run check:fast` passes.
