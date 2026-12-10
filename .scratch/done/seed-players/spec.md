# Create Players from the supplied seed file

**Status:** resolved

## Problem Statement

Clash has 32 Simulated Teams and a Player model, but it needs Players derived from the supplied seed file. The source uses a broader representation than the current Player model, so loading it requires explicit mapping rules.

## Solution

Provide an explicit, repeatable operation that reads the supplied file, maps its Player records to the existing Player model, validates them, and loads them into the intended DuckDB database. Preserve existing data and report conflicts without partial writes.

## User Stories

1. As a simulation developer, I want the Players from the supplied file available in Clash, so that Simulated Teams have Players.
2. As a data maintainer, I want each Player associated with the correct Simulated Team, so that the source Team assignment is preserved.
3. As a simulation developer, I want each Player to have a stable Player ID, so that later references identify the same Player.
4. As a data maintainer, I want the Player's name preserved, so that the Player can be identified by people.
5. As a simulation developer, I want each Player's 21 Base Ratings loaded, so that the simulation can use them.
6. As a simulation developer, I want Player Position, Detailed Position, and Player Unit to be valid together, so that the model's position rules remain consistent.
7. As a simulation developer, I want age and injury status represented consistently, so that Player records conform to the current model.
8. As a data maintainer, I want malformed or unmappable records reported, so that I can identify the source and reason for a failed load.
9. As a data maintainer, I want loading to be repeatable, so that rerunning it does not create duplicates or silently alter Players.
10. As a data maintainer, I want conflicts to leave the database unchanged, so that a failed load does not produce a partial roster.
11. As a developer, I want the loader tested against an isolated DuckDB database, so that tests do not modify the working database.

## Implementation Decisions

- Read the supplied Player seed file as input. Its root object contains a `players` array. The inspected version contains 1,664 Player records: 52 for each source Team ID from 0 through 31.
- Preserve the source file as the input; its additional historical and game-specific fields do not become Player attributes unless they are part of the existing model.
- Map the current source `tid` to the existing Team ID assignment from the Team seed: source `tid` 0 maps to `tm01`, through `tid` 31 mapping to `tm32`. Verify that each referenced Simulated Team exists.
- Construct `playerName` from the supplied first and last names. Map the 21 named Base Ratings from the Player's ratings record, including the rating `hgt` rather than the separate physical-height field. The inspected file has one ratings record per Player, all for 2026; do not silently choose among multiple ratings records if the input changes.
- Map each source `pid` to a stable Player ID by adding 1000 and prefixing `pl` (for example, `0` → `pl1000`). Reject IDs outside the existing `pl1000`–`pl9999` range; report conflicts and roll back the load.
- For the 691 Players with source positions `OL`, `DL`, or `S`, use the Detailed Positions in `espn-positions.csv`. For other Players, use their source positions. Derive Player Position and Player Unit from the selected Detailed Position according to the existing model. Keep the source birth year and Team assignment, including when ESPN differs. Calculate age as 2026 minus the source birth year; this is an approximation because the file has no birth date. Map `Healthy` to `healthy`, and both `Official PUP designation` and `Official EXE designation` (exempt) to `injured`. Validate the resulting records through the existing TypeScript Player model and the database constraints.
- Use an explicit load operation. Repeating a load with identical Players should not create duplicates. If an existing Player conflicts with a mapped source record, report the conflict and roll back the load; do not silently overwrite records.
- Use the existing row-mapping tests as prior art. Keep SQL ANSI-compliant, with only the already approved Team-name index exception.

## Testing Decisions

- Test observable results at the existing Player validation and JSON mapping boundary, followed by loading into an isolated DuckDB database. Do not test internal implementation details.
- Verify every accepted source Player's ID, Team, name, position fields, age, injury status, and all 21 Base Ratings against the source and the agreed rules.
- Test a complete load, a repeat load, malformed input, missing Team references, conflicting Player IDs, and rollback when a later record fails. Tests must not open or modify the working database.
- Verify that a changed input with multiple ratings records or an unmappable source value is reported rather than silently guessed.

## Out of Scope

- Importing the source's awards, career statistics, draft history, contracts, and other fields not in the current Player model.
- Adding separate NFL Player identities, transfer history, returner roles, or new simulation behavior.
- Expanding the Player model solely to accommodate source fields without an agreed model change.

## Further Notes

The inspected file is `database/seed-players.json`, with SHA-256 `767181ef124b1a5716892f6ac5690411bbfe3381701822c6f42fa97ecbe5b32b`. The file currently has unique `pid` values from 0 to 4095, 32 distinct source Team IDs, and one 2026 ratings record per Player. All 21 required ratings are integers in the model's 0–100 range.

### ESPN position research

The accompanying `espn-positions.csv` supplies all 691 missing Detailed Positions. It records the ESPN evidence and labels matching and position assumptions. The mapping uses an explicit ESPN roster position when available; otherwise it uses the first position listed in the ESPN depth chart, including when that differs from the broad roster position. ESPN positions take precedence over the source's broad position.

When no detailed ESPN position is available, use these simplifying assumptions: ESPN `OT` or `OL` → `LT`, `G` → `LG`, and `S` → `FS`; when no usable ESPN match exists, source `OL` → `LT`, `DL` → `DT`, and `S` → `FS`. These defaults are simulation assumptions, not verified player positions. Unique ESPN candidates and name-suffix variations may be treated as matches even when the ESPN birth year differs; retain the birth year and Team assignment from the original seed file.

The mapping contains 315 explicit roster positions, 356 first-listed depth-chart positions, and 20 defaulted positions. The CSV flags 79 records with matching or position assumptions. This is a snapshot of ESPN research, not a claim that every match or position was individually verified.

## Comments

- 2026-11-25: Resolved retroactively. Implemented in 19a056b; `npm test` passes (8/8).
