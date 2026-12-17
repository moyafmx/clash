# SQL

## Layout

| Path | Contents | Edited by |
| --- | --- | --- |
| `schema.sql` | Application tables; metric columns and the Rank Metric tables are generated | Hand, `npm run stats:generate:representation`, and `npm run stats:generate:rank-metrics` |
| `contracts/schema.json` | Approved tables, views, and functions | Hand, for approved design changes |
| `validation/` | Standalone queries used by `npm run db:validate` | Hand or generator, as marked in each file |
| `validation/templates/` | Shared copied-continuation rule and query templates | Hand |
| `stats/credits/` | Statistics SQL source components | Hand |
| `stats/templates/` | Aggregation and projection templates | Hand |
| `stats/calculate-*-game-stats.sql`, `stats/examples/` | Complete queries and runnable examples | `npm run stats:generate:calculations` only |
| `stats/calculate-team-rank-metrics*.sql` | Complete Rank Metric queries, own and Allowed | `npm run stats:generate:rank-metrics` only |

Local data never lives here. The DuckDB database, its rebuild backup, and other uncommitted files belong in the gitignored `local-only/` folder at the repository root.

## Validation SQL

The Play State and Game Clock queries share the [copied-continuation rule](validation/templates/copied-continuations.sql). Edit the rule or the query templates in `validation/templates/`, then run `npm run db:generate:validation`. The generated queries run directly in DuckDB and need no helper database objects. `npm run check` detects stale generated queries.

## Statistics SQL

The SQL in `stats/` calculates statistics from validated Games, current Player records, Plays, Events, Game States, and Sideline Stats. It is independent of the TypeScript calculator. The [Metric Reference](../docs/design/METRIC-REFERENCE.md) owns the football formulas and intentional simplifications.

## Complete Player calculation

[calculate-player-game-stats.sql](stats/calculate-player-game-stats.sql) is a complete generated SELECT. Open it directly in DuckDB, or run it from the repository root with the DuckDB CLI:

```sh
duckdb local-only/nonstop.duckdb < sql/stats/calculate-player-game-stats.sql
```

No generator invocation is needed before executing the committed query. It uses query-local WITH clauses and does not require helper views or populated statistics tables. It returns one row for every Player in either participating Team Roster for each completed Game, including zero-stat Players. Results are ordered by Game and Player. A completed Game has final Game State marker 999; incomplete Games return no summary rows.

The SELECT returns rows; it does not insert them into `fact_player_game_stats`. Applications may explicitly materialize the returned rows after validation. Player statistics take `snaps`, Player First Downs, and Fourth Down Conversions from `fact_player_sideline_stats`, 0 without a row, and `games_played` is 1 when it is above 0.

The seed-only local rebuild loads shared Teams, a Season, the default League, Players, and Scheduled Games. Game tables start empty. It therefore produces no Player statistics until validated completed-Game records have been inserted. Tests execute the SQL against real in-memory DuckDB databases containing validated shared fixtures.

## Complete Team calculation

[calculate-team-game-stats.sql](stats/calculate-team-game-stats.sql) is the corresponding complete generated Team SELECT. Execute it directly in DuckDB, or run:

```sh
duckdb local-only/nonstop.duckdb < sql/stats/calculate-team-game-stats.sql
```

It embeds the same authoritative credit components as the Player calculation plus Team scoring, advancement, and possession calculations. It does not read `fact_player_game_stats`, `fact_team_game_stats`, or helper views. Each completed Game returns exactly two rows, ordered by Game and then home Team followed by away Team. The output includes identifiers, full and Period scores, shared production, derived totals, longest values, first downs, down efficiency, two-point conversions, Drives, and possession seconds.

Penalties and penalty yards are Team-only: they count every accepted foul against the Team, whether or not its flag names a Player. The query preserves the current Event-based attribution and intentional simplifications from the Metric Reference.

The Team SELECT returns rows without inserting them into `fact_team_game_stats`. Materialization is a separate explicit application action. Both complete queries select completed Games using final Game State marker 999, and both return no summary for an incomplete Game.

## Rank Metric calculation

[calculate-team-rank-metrics.sql](stats/calculate-team-rank-metrics.sql) and [calculate-team-rank-metrics-allowed.sql](stats/calculate-team-rank-metrics-allowed.sql) are complete generated SELECTs over `fact_team_game_stats`, so they need materialized Team Game Stats. Each returns one row per League, complete Week, and Team with Games played and, for every tracked metric, its cumulative total, per-Game average, and both ranks. `RANK_METRICS` in `src/rank-metrics.ts` defines the metrics; edit it, then run `npm run stats:generate:rank-metrics`, which also regenerates both tables at the end of `schema.sql`. Storing a League's Games materializes the rows into `fact_team_rank_metrics` and `fact_team_rank_metrics_allowed`. `calculateRankMetrics` in the same module returns the same rows from in-memory Team Game Stats without DuckDB; the DuckDB tests and `npm run db:validate` require both calculations to equal the stored tables.

## Smaller runnable examples

Each example below is a complete SELECT containing only its required query-local dependencies. Run it in the same way as the complete query, substituting the example filename. The files do not create views or tables, write source records, or require precomputed summaries.

| Example | Output |
| --- | --- |
| [Offense](stats/examples/offense.sql) | Passing, receiving, rushing, and ball security, including continuing own-Team recovery movement |
| [Returns](stats/examples/returns.sql) | Kick, punt, interception, fumble, and field-goal return counts where defined, movement, and touchdowns |
| [Kicking and punting](stats/examples/kicking.sql) | Field-goal bands and longest candidates, extra points, kickoffs, onside kicks, punts, and fair catches |
| [Accepted penalties](stats/examples/penalties.sql) | Accepted foul counts and absolute enforcement yards, with flag attribution included in the query |
| [Defense](stats/examples/defense.sql) | Tackles, assists, tackles for loss, sacks, interceptions, forced fumbles, recoveries, and safeties |
| [Scoring](stats/examples/scoring.sql) | One row per Game and Team with identity, final points, and Q1–Q4/OT points |
| [Advancement](stats/examples/advancement.sql) | One row per Game and Team with first-down categories, third/fourth-down attempts and conversions, and two-point attempts and makes |
| [Possession](stats/examples/possession.sql) | One row per Game and Team with Drives, summed starting field positions, and possession seconds |

The first five examples return contribution rows: `league_id`, `game_id`, `action_id`, `team_id`, `player_id`, `metric`, and `value`. A Player may have multiple contributions to the same metric in one continuing action. For example, a completion followed by own-Team recovery movement credits the original passer twice; summing their passing-yard contributions gives the action's total. Longest values require per-action aggregation and the Game-level maximum performed by the complete calculation; do not sum longest candidates across a Game.

A null `player_id` denotes a contribution without Player attribution. Penalty contributions keep the fouler's `player_id` when the flag names one; it marks that Player as having played, but penalties are stored only for Teams. An incomplete pass without a named intended receiver can produce an internal unnamed target contribution; targets have no Team storage. Negative movement retains its sign. The first five examples show raw Recorded contributions from supplied records, including incomplete Games. The scoring example requires a final Game State. The advancement and possession examples inspect all stored Games and can expose partial totals or zero rows before action is recorded; they are reference calculations, not a completed-Game summary contract. Use the two complete queries when completed-Game filtering is required.

To study one contribution metric in the first five examples, add a `WHERE metric = 'pass_yards'` filter before the example's final ORDER BY, using the desired metric name. This changes which contributions are displayed, not the attribution formula. The three Team examples instead return named metric columns; select the desired columns or filter by `game_id` and `team_id`.

## Sources and regeneration

The smaller SQL source components in `stats/credits/` are the authoritative, independently authored calculation rules. Some components reference another query-scoped component and are not complete standalone examples. The generated examples embed the required dependencies, so use the example files for direct execution.

The calculation generator composes those sources into the complete Player and Team queries and smaller examples. Readable SQL templates hold aggregation and final projections; the TypeScript generator supplies catalog-driven column lists. Formulas are not copied into a separate handwritten example implementation. To regenerate and check all committed statistics artifacts from the repository root:

```sh
npm run stats:generate:representation
npm run stats:generate:calculations
npm run check:stats-generated
```

The same check is part of `npm run check` and fails if any generated query or example is stale. Commit SQL source changes together with their generated outputs, documentation, and tests.

Application database initialization installs only the seven source tables, `fact_player_sideline_stats` included, and the two statistics fact tables, `fact_player_game_stats` and `fact_team_game_stats`. No statistics helper views, macros, functions, or replacement tables are installed. Intermediate names such as `game_stat_values` exist only inside each SELECT’s WITH clauses and disappear when that query finishes. Both complete queries and all eight examples leave source rows and the database object catalog unchanged. Rebuild an older local database with the project’s existing `npm run db:rebuild` workflow to obtain the revised schema; that rebuild is seed-only.

## Representation ownership

Player Game Stats and Team Game Stats types, parsers, JSON properties, row mappings, and stored columns belong to the representation contract. Calculators consume that contract. Longest aggregation, credit allocation, and derived formulas belong to calculation implementations.

The stored field catalog in `src/game-stat-metrics.ts` lists Player and shared fields, Team-only fields, derived Team fields, Team points, and Player Sideline Stats; the types, parsers, and row mappings are built from it at runtime. Each entry names its family, which picks the example SQL and test file the Game Stats inventory links, and whether a Team calculation reads it from possession or advancement. A `long` entry names the `yards` metric whose largest single-action total it keeps, or null when its credits are the distances themselves, as for `fg_long`; both calculations take that pairing from the catalog. To add a metric, add its catalog entry, its TypeScript and SQL credits, and its Metric Reference formula, then run `npm run stats:generate:representation` and `npm run stats:generate:calculations`; the matching `check:` scripts verify them. A neutral zero-valued record constructor supplies the existing metric shape without interpreting Game records.

## Structural validation and formula auditing

`checkStoredDatabaseStructure` validates source Game records and statistics structure, identities, completion, and full roster/Team coverage. It needs no calculator and accepts Games without materialized summaries. Successful structural validation does not establish formula correctness.

`checkStoredDatabase` composes structural validation with formula comparison and requires a calculator argument. `loadGameFiles` and `replaceLeagueGames` take the calculator and run this check inside their transaction, so a League that fails it is not stored. The validation, rebuild, and simulation commands explicitly select `calculateGameStats`. A different implementation can supply the same completed-Game result contract, including asynchronously calculated SQL results, without changing the data model or storage code. The existing TypeScript entry point remains synchronous.

The calculator-unavailable isolation test loads representation, checks its generation, typechecks consumers, and runs real DuckDB calculations and storage audits without the TypeScript metric implementation. It also changes a calculation formula in an isolated copy and verifies that stale calculation outputs are rejected while representation artifacts remain unchanged.

## How TypeScript interprets Game records

`checkGameRecords` validates the Game and returns its Play timeline. Each entry includes the Initial Game State, the following state when present, ordered Events, and the effective start and end Clock. The effective Clock carries elapsed time through copied continuation snapshots. The TypeScript calculator uses the timeline to attribute possession time and follows continuation Fumbles and linked penalty enforcement to determine punt placement.

Each Play's Recorded Events supply shared movement facts, including own-Team recovery, a fumble after a dropback, and the movement preceding a tackle. Offensive, defensive, and advancement calculations apply their own credit rules to those facts.

## Checking statistics changes

Run `npm run check:stats-representation` to check the generated schema columns and the logical data model's metric property table and examples. Run `npm run check:stats-calculations` to check the standalone SQL and calculation examples. `npm run check:static`, part of both `npm run check:fast` and `npm run check`, runs both.

The shared round trip compares the TypeScript and SQL results, checks JSON conversion, and audits both sets of stored summaries. Dedicated tests check incomplete-Game filtering, independent expected values for the SQL examples, and repeated execution without database changes. The isolation proof exercises structural validation and SQL formula auditing with the TypeScript calculator absent.
