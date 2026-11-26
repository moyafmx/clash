# Rename Simulated Team and SimGame to Team and Game, with legible Team keys and star-schema tables

**Status:** resolved

## Problem Statement

The design documents now describe Teams and Games, legible Team IDs such as `CLE`, and star-schema table names. The code, schema, and seeded data still implement the previous model: Simulated Teams and SimGames, opaque Team IDs such as `tm07` in every reference, a separate short name, `sg` Game IDs, and `sim_`-prefixed tables. Until they match, the code contradicts the glossary, the conceptual and logical models, and ADR-0001 and ADR-0002. Anyone reading stored data sees `tm07` where the model promises `GB`.

## Solution

Bring the TypeScript model, row mapping, database schema, and seed data in line with logical model v0.8. A Team is identified by its legible `teamId` (its NFL abbreviation), which is the primary key that Players and Games reference. Its former ID is kept as a unique `teamCode` that nothing references. Games use `gm` IDs. Tables are named `dim_teams`, `dim_players`, and `dim_games`. The existing seed data is rewritten under the new keys and the local database is rebuilt from it. Tests at the existing round-trip seam prove the whole path works end to end, including the seeded data.

## User Stories

1. As a developer, I want the TypeScript Team type to be named `Team`, so that the code uses the glossary term.
2. As a developer, I want the TypeScript Game type to be named `Game`, so that the code uses the glossary term.
3. As a developer, I want a Team's `teamId` to be its two- or three-letter uppercase NFL abbreviation, so that references are legible without a join.
4. As a developer, I want a Team to carry a `teamCode` from `tm01` to `tm32`, so that the former stable code is preserved.
5. As a developer, I want `teamCode` to be required and unique, so that it remains a reliable alternate identifier.
6. As a developer, I want nothing to reference `teamCode`, so that there is only one way to refer to a Team.
7. As a developer, I want the separate short name removed from Team, so that the same value is not stored twice.
8. As a developer, I want a value such as `tm01` to be rejected as a `teamId`, so that old-format IDs cannot slip through validation.
9. As a developer, I want a value such as `CLE` to be rejected as a `teamCode`, so that the two identifiers cannot be confused.
10. As a developer, I want a Player's `teamId` to reference the new `teamId`, so that Player rows read `GB` and not `tm07`.
11. As a developer, I want a Game's home and away Team IDs to reference the new `teamId`, so that Game rows are legible.
12. As a developer, I want a Game still to require two different Teams, so that the existing rule is preserved.
13. As a developer, I want Game IDs to run from `gm0001` to `gm9999`, so that the ID no longer carries the removed Sim qualifier.
14. As a developer, I want `gm0000` and any `sg`-prefixed ID rejected, so that only the new format is valid.
15. As a developer, I want the Game identity field named `gameId`, so that it matches the logical model.
16. As a developer, I want the Team table named `dim_teams`, so that it follows the star-schema naming rule.
17. As a developer, I want the Player table named `dim_players`, so that it follows the star-schema naming rule.
18. As a developer, I want the Game table named `dim_games`, so that it follows the star-schema naming rule.
19. As a developer, I want constraint names to use the new table names, so that database errors name the right table.
20. As a developer, I want each table name to be derivable from its TypeScript type, so that I can find one from the other without a lookup.
21. As a developer, I want the JSON row fields to match the new column names (`team_id`, `team_code`, `game_id`), so that rows map mechanically to and from TypeScript.
22. As a developer, I want validation error messages to say "Team" and "Game", so that messages use the glossary vocabulary.
23. As a developer, I want the committed Team seed data rewritten so that every Team has its abbreviation as `team_id` and its former ID as `team_code`, so that the seed matches the model.
24. As a developer, I want the committed Player seed data rewritten so that every Player's `team_id` is the new Team ID, so that no stale references remain.
25. As a developer, I want every seeded Player still to belong to the same Team as before the rewrite, so that the re-seed changes keys and not facts.
26. As a developer, I want all 32 seeded Teams and every seeded Player to load into the rebuilt database with all references satisfied, so that I know the seed and schema agree.
27. As a developer, I want the local database rebuilt from the new schema and seed data, so that my working copy matches the model.
28. As a developer, I want the one-off rewrite script deleted after use, so that the repo does not accumulate one-time loaders.
29. As a developer, I want the existing Player rules (IDs, ratings, ages, names, position combinations) unchanged, so that the rename does not regress them.
30. As a future agent, I want no remaining `SimTeam`, `SimGame`, `sim_` table, or short-name identifiers in the code, so that I am not misled by the old vocabulary.
31. As a future agent, I want the code to follow ADR-0002 (natural key for Teams), so that I do not "fix" it back to a surrogate key.

## Implementation Decisions

- **Model module.** Rename `SimTeam` to `Team` and `SimGame` to `Game`. Rename `SimGameId` to `GameId` and `simGameId` to `gameId`. Remove `TeamShortName`; add a branded `TeamCode`. `TeamId` validation becomes two or three uppercase letters; `TeamCode` validation is `tm01` through `tm32`; `GameId` validation is `gm0001` through `gm9999`. The Team parser accepts `teamId`, `teamCode`, `teamName`, and `region`, and keeps the existing trimming and nonblank rules. Parser names follow the type names (`parseTeam`, `parseGame`), and error messages use "Team" and "Game".
- **Row mapping module.** Team rows have `team_id`, `team_code`, `team_name`, `region`. Game rows have `game_id`, `home_team_id`, `away_team_id`. Player rows are unchanged except that `team_id` now holds the new Team ID. Row-to-model and model-to-row mapping stays mechanical: snake_case columns to camelCase properties.
- **Schema.** Follow logical model v0.8. `dim_teams` has `team_id` as primary key (two or three uppercase letters) and `team_code` as a required, unique column (`tm01` through `tm32`). `dim_games` uses `game_id` with the `gm` format, references `dim_teams (team_id)` for home and away, and keeps the distinct-Teams check. `dim_players` references `dim_teams (team_id)`. Constraint names take the new table-name prefixes. Keep the existing DuckDB-specific enforcement of Team name and region rules, including the lowercase-unique index on Team name, renamed to the new table.
- **Seed data.** Re-seed rather than migrate. A one-off script rewrites the committed Team data (old ID becomes `team_code`, short name becomes `team_id`) and the Player data (each `team_id` mapped through that table), then is deleted. The rebuilt local database is created from the schema and the rewritten seed data. The local database file is not committed.
- **Naming rule.** Table name is `dim_` or `fact_` plus the snake_case plural of the TypeScript type (ADR-0001). All three tables in this slice are dimensions.
- **No change to domain meaning beyond the renames.** Player identity, ratings, ages, positions, and injury status are untouched.

## Testing Decisions

- Tests check external behavior: which inputs are accepted or rejected, and that data survives the full path unchanged. They do not test internal helpers.
- **Primary seam: the DuckDB round trip.** It already takes a TypeScript object to a row, into DuckDB built from the real schema, and back. Extend it to:
  - round-trip a Game (`gm0001`, home `CLE`, away `NE`) alongside the Team and Player, proving that Game references resolve to the new `team_id`;
  - load every committed Team and Player seed row through the row parsers into `dim_teams` and `dim_players`, proving that 32 Teams load, every Player reference resolves, and no `tm`-format value remains in a reference.
- **Secondary seam: the parser and mapping tests.** Cover the validation rules the database cannot show clearly: a `teamId` must be 2–3 uppercase letters, and `tm01` is rejected as one; a `teamCode` must be `tm01`–`tm32`, and `CLE` is rejected as one; `gm0001` is accepted, and `gm0000` and `sg0001` are rejected; Team and Game mapping goes both ways with the new field names.
- Prior art: the existing round-trip test, model tests, and row tests. Keep their style.
- The full suite and the type check both pass at the end.

## Out of Scope

- Drives, Plays, Events, Game States, and any `fact_` tables.
- Any change to Player identity, ratings, position rules, or Player ID format.
- Seeding any Games.
- Changes to the glossary, the conceptual or logical models, or the ADRs; they were updated in the design commit this spec follows.
- Preserving data in the existing local database; it is rebuilt.

## Further Notes

- Source of truth: `GLOSSARY.md` v0.2, conceptual model v0.6, logical model v0.8, ADR-0001, and ADR-0002.
- When this spec is implemented, resolve it as described in the tracker doc ("When a skill finishes a ticket"), in the same commit as the code.

## Comments

- 2026-11-25: Resolved. Implemented in 20bdecd, with review fixes in this commit. Verified by `npm test` (11/11 pass, including a DuckDB round trip of a Team, Game, and Player and a load of every seeded row) and `npm run typecheck`. `database/nonstop.duckdb` was rebuilt (32 Teams, 1664 Players), and every Player kept the same Team as in the previous database. `/code-review` against this spec found no missing or incorrect requirements. Its fixes: an explicit check that no tm-format reference remains, and tests now use `ratingKeys` instead of repeating the rating list.
