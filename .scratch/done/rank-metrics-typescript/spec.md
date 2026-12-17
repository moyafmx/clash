# Calculate Rank Metrics in TypeScript

Status: resolved

Source: grilling session of 2026-12-16 on the Season Export (see `.scratch/done/season-export/state.md`), which needs Rank Metrics without the database. Split out as its own spec at the user's request. Decision record: `docs/adr/0012-season-export-without-database.md`. Terms: Rank Metric, Team Record, Division Rank, Conference Rank, Team Game Stats, Week, and Season Export in `GLOSSARY.md`. Prior specs: `.scratch/done/rank-metrics/spec.md`, `.scratch/done/team-standings/spec.md`.

## Problem Statement

Rank Metrics, Team Records, Division Ranks, and Conference Ranks exist only as SQL generated from `RANK_METRICS` and `RANK_TABLES` in `src/rank-metrics.ts`, and only DuckDB can run it. The Season Export must simulate a League and write its file with no database and no DuckDB library, so today it can't include Rank Metrics. Game Stats already has a TypeScript calculation that the SQL is checked against. Rank Metrics has no such second calculation.

## Solution

Add a TypeScript calculation that takes one League's Teams, Scheduled Games, and Team Game Stats and returns, for every complete Week, the same rows as `fact_team_rank_metrics` and `fact_team_rank_metrics_allowed`. It is built from the same `RANK_METRICS` and `RANK_TABLES` definitions, and importing it doesn't load DuckDB. The SQL stays the calculation the database stores. The DuckDB test tier and `npm run db:validate` require the two calculations to match exactly.

## User Stories

1. As the Season Export, I want each complete Week's Rank Metrics for every Team without a database, so that I can write them to the export file.
2. As the Season Export, I want each complete Week's Allowed Rank Metrics for every Team, so that the file shows what each Team gave up.
3. As the Season Export, I want each Team's Record, Division Rank, and Conference Rank per Week, so that the file shows the standings as they changed.
4. As the Season Export, I want to import the calculation without loading `@duckdb/node-api`, so that the export has no database dependency.
5. As a League analyst, I want a Team on bye to keep its previous totals and still be ranked, so that every Team appears in every Week.
6. As a League analyst, I want a Team with no Games played to have no per-Game averages or per-Game ranks, and total ranks that count its zero totals, so that the rows match the SQL.
7. As a League analyst, I want tied values to share a rank and the next rank to skip, so that ties follow standard competition ranking, as in the SQL.
8. As a League analyst, I want Division and Conference Ranks to follow the same tie-break steps as the SQL (win percentage, point differential per Game, points scored per Game, head-to-head among the Teams still tied, then the fixed draw), so that both calculations seed Teams identically.
9. As a League analyst, I want Division leaders seeded above every other Team in their Conference, so that Conference Ranks follow NFL seeding.
10. As a League analyst, I want only complete Weeks to have rows (the Week and every earlier Week have all their Scheduled Games played), so that a partial League never shows partial standings.
11. As the maintainer, I want every Rank Metric definition, rank direction, and Allowed reversal to come from `RANK_METRICS` and `RANK_TABLES`, so that adding a metric changes both calculations at once.
12. As the maintainer, I want the DuckDB tests to require the TypeScript rows to equal the SQL rows, column for column, on the existing hand-built Leagues, so that the two can't drift.
13. As the maintainer, I want `npm run db:validate` to compare each stored League's Rank Metric tables with the TypeScript calculation, so that a full simulated Season is cross-checked too.
14. As the maintainer, I want fast tests of the TypeScript calculation on hand-built Leagues, so that `npm run check:fast` covers byes, ties, tie-breaks, incomplete Weeks, and the Allowed reversal.
15. As an agent working in the repo, I want the module map to say where the calculation lives, so that I can find it.

## Implementation Decisions

- **Input**: the League ID, Season ID, Teams (`team_id`, Conference, Division), Scheduled Games (Week, home and away Teams), and the League's Team Game Stats records. A League's Teams are the Teams in its schedule, as in the SQL's `LEAGUE_TEAMS`.
- **Output**: two lists of rows, one per complete Week and Team for each Rank Metric table. Each row uses the table's snake_case column names, in the table's column order, with the same values the SQL returns: integers for totals, ranks, and Records; a double or null for per-Game averages; null per-Game ranks when `games_played` is 0. There is no camelCase record type. Rank Metric columns are generated from `RANK_METRICS`, and the Season Export writes snake_case rows.
- **Same arithmetic as the SQL**:
  - a Game's metric value is the sum of its `sources` columns, read from the Team's own row, or the opponent's row for the Allowed table;
  - a per-Game average is the total divided by Games played, as a double;
  - win percentage is (wins + ties / 2) / Games played;
  - point differential per Game is (points − points allowed) / Games played;
  - points scored per Game is `points_per_game`.
  
  Head-to-head compares tie-break values for exact equality, as the SQL's `IS NOT DISTINCT FROM` does, so these values are computed in the same order of operations.
- **Ranks**: standard competition ranking within the League and Week, best first. The direction comes from the metric's `best` and the table's `reversed`. Per-Game ranks put null last and are null when Games played is 0.
- **Standings** (own table only): Division Rank is `row_number` over win percentage, then point differential per Game, then points scored per Game, each best first with nulls last, then head-to-head, then the fixed draw. Conference Rank orders Division leaders first and then uses the same steps, with head-to-head among the Teams still tied that share the same leader status. Head-to-head is the Team's win percentage in Games through the Week against the other Teams still tied in its group, or .500 when it has met none of them. The fixed draw is the lowercase hex MD5 of `league_id|season_id|week|team_id`, ascending, matching DuckDB's `md5`.
- **Module layout**: `src/rank-metrics.ts` becomes free of DuckDB imports and keeps `RANK_METRICS`, `RANK_TABLES`, the SQL and DDL generators, and the new calculation. The DuckDB functions (`rebuildRankMetrics`, `checkStoredRankMetrics`, the standing-rank checks) move to a module that may import DuckDB, `src/rank-metrics/` or `src/league-games.ts`, whichever keeps the module map honest. `RankTable.standings.check` moves with them. A repository check or test asserts that the calculation's import graph doesn't reach `@duckdb/node-api`.
- **`db:validate`**: for each stored League, it reads the Teams, Scheduled Games, and Team Game Stats, runs the TypeScript calculation, and requires both stored tables to equal it row for row, beside the existing SQL recalculation check.
- **Unchanged**: the SQL, the generated files, the schema, `npm run db:rebuild`, and `sim:season`. The database keeps storing the SQL's rows.

## Testing Decisions

- Tests check only what the calculation returns for given inputs, never how it gets there.
- **Fast tier** (`npm run check:fast`), new TypeScript tests on hand-built Leagues, reusing the scenarios in `test/rank-metrics.test.ts`:
  - a bye keeps totals and stays ranked;
  - an incomplete Week and every later Week have no rows;
  - tied totals share a rank;
  - a Team with no Games played has null per-Game values;
  - the Allowed table reads opponent values and ranks the other way;
  - a metric with several sources sums them;
  - Division tie-breaks at each step, head-to-head included;
  - a Division leader is seeded above a better-Record wild card;
  - the fixed draw decides a full tie, with the expected MD5 order.
- **DuckDB tier** (`npm run check`): each hand-built League in `test/rank-metrics.test.ts` is stored, and the SQL rows equal the TypeScript rows for both tables, column for column. One League built from a short simulated schedule (seeded) is added, to cover realistic values and float averages.
- **`db:validate`** covers League DEFAULT's full Season through the new comparison.
- Verify with `npm run check:fast`. Run `npm run check` and `npm run db:validate` before the final commit.

## Out of Scope

- The Season Export itself (`.scratch/done/season-export/`).
- Replacing the SQL calculation or storing TypeScript rows in the database.
- New Rank Metrics, changed tie-breaks, or changed bye handling.
- A camelCase Rank Metric record type, parsers, or row mappings.

## Further Notes

The Season Export will call this calculation once per simulated Season, with the Team Game Stats of every Game, and read each Week's rows.
