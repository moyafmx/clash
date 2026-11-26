# Create the initial 32 Simulated Teams

**Status:** resolved

## Problem Statement

Clash has a model and database schema for Simulated Teams, but the simulation needs the 32 Teams and their names and regions supplied by the project owner.

## Solution

Create the 32 Simulated Teams listed below using the existing Team model and DuckDB schema. Each Team has a stable Team ID, short name, Team name, and region.

## User Stories

1. As a simulation developer, I want the 32 supplied Simulated Teams available, so that I can use the intended Teams in Clash.
2. As a simulation developer, I want each Team to have a stable Team ID, so that other records can refer to it reliably.
3. As a data maintainer, I want the supplied short names preserved, so that each Team can be identified by its established abbreviation.
4. As a data maintainer, I want Team names stored without their geographic regions, so that the two properties retain their distinct meanings.
5. As a simulation developer, I want each Team's region preserved, so that Teams can be associated with their geographic names.
6. As a data maintainer, I want multiple Teams to share a region, so that New York and Los Angeles are represented correctly.
7. As a data maintainer, I want the Team records validated against the current model, so that the resulting data obeys its constraints.
8. As a data maintainer, I want repeated loading of the same records to be safe, so that it does not create duplicates or silently change data.
9. As a data maintainer, I want a conflicting existing record reported without a partial load, so that existing Team data is not silently overwritten.
10. As a developer, I want to verify the exact 32 records in an isolated DuckDB database, so that tests do not modify the working database.

## Implementation Decisions

- The table below is the authoritative input for this work. Preserve the spelling and capitalization of every region, Team name, and short name.
- Map `abbrev` to `shortName`, `name` to `teamName`, and `region` to `region`. The Team name excludes its geographic region.
- Assign stable Team IDs in supplied `tid` order: add one to `tid` and use the existing `tm01` through `tm32` format. For example, `tid` 0 maps to `tm01` and `tid` 31 maps to `tm32`. These IDs are assignments for this dataset, not a change to the Team ID format.
- The supplied `cid` and `did` values are retained in the source table for traceability. Conference and division are not properties of the current Team model and are not added to the schema in this work.
- Validate records through the existing Team model and apply its database constraints, including lowercase-based Team-name uniqueness and unique short names. Keep the supplied Team data synchronized with the TypeScript, JSON, and SQL representations.
- Load the records into the intended DuckDB database through an explicit operation. Repeating a load with identical records leaves the same 32 Teams. If existing records conflict with a supplied Team ID, short name, or Team name, report the conflict and leave existing data unchanged; do not silently replace Teams.
- Keep SQL ANSI-compliant, except for the already approved PostgreSQL-compatible expression index used for case-insensitive Team-name uniqueness.

### Supplied Team records

| tid | cid | did | Team ID | region | teamName | shortName |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | tm01 | New England | Patriots | NE |
| 1 | 0 | 0 | tm02 | New York | Jets | NYJ |
| 2 | 0 | 0 | tm03 | Buffalo | Bills | BUF |
| 3 | 0 | 0 | tm04 | Miami | Dolphins | MIA |
| 4 | 0 | 1 | tm05 | Baltimore | Ravens | BAL |
| 5 | 0 | 1 | tm06 | Cincinnati | Bengals | CIN |
| 6 | 0 | 1 | tm07 | Cleveland | Browns | CLE |
| 7 | 0 | 1 | tm08 | Pittsburgh | Steelers | PIT |
| 8 | 0 | 2 | tm09 | Houston | Texans | HOU |
| 9 | 0 | 2 | tm10 | Indianapolis | Colts | IND |
| 10 | 0 | 2 | tm11 | Jacksonville | Jaguars | JAX |
| 11 | 0 | 2 | tm12 | Tennessee | Titans | TEN |
| 12 | 0 | 3 | tm13 | Denver | Broncos | DEN |
| 13 | 0 | 3 | tm14 | Kansas City | Chiefs | KC |
| 14 | 0 | 3 | tm15 | Los Angeles | Chargers | LAC |
| 15 | 0 | 3 | tm16 | Las Vegas | Raiders | LV |
| 16 | 1 | 4 | tm17 | Dallas | Cowboys | DAL |
| 17 | 1 | 4 | tm18 | New York | Giants | NYG |
| 18 | 1 | 4 | tm19 | Philadelphia | Eagles | PHI |
| 19 | 1 | 4 | tm20 | Washington | Commanders | WSH |
| 20 | 1 | 5 | tm21 | Chicago | Bears | CHI |
| 21 | 1 | 5 | tm22 | Detroit | Lions | DET |
| 22 | 1 | 5 | tm23 | Green Bay | Packers | GB |
| 23 | 1 | 5 | tm24 | Minnesota | Vikings | MIN |
| 24 | 1 | 6 | tm25 | Atlanta | Falcons | ATL |
| 25 | 1 | 6 | tm26 | Carolina | Panthers | CAR |
| 26 | 1 | 6 | tm27 | New Orleans | Saints | NO |
| 27 | 1 | 6 | tm28 | Tampa Bay | Buccaneers | TB |
| 28 | 1 | 7 | tm29 | Los Angeles | Rams | LAR |
| 29 | 1 | 7 | tm30 | Arizona | Cardinals | ARZ |
| 30 | 1 | 7 | tm31 | Seattle | Seahawks | SEA |
| 31 | 1 | 7 | tm32 | San Francisco | 49ers | SF |

## Testing Decisions

- Test observable behavior through the existing Team validation and JSON mapping boundary and an isolated DuckDB database. Assert the resulting Teams and errors, not internal implementation details.
- Validate all 32 records and compare every Team ID, short name, Team name, and region with the supplied table. Check the two shared regions and unique Team names and short names.
- Verify loading twice produces the same 32 records. Verify conflicting IDs, short names, and Team names fail without partial writes or modification of existing records.
- Use the existing Team-model, row-mapping, schema, and TypeScript-to-DuckDB round-trip tests as prior art. Run tests without opening or changing the working database.

## Out of Scope

- Adding conference, division, Player, roster, or schedule data.
- Changing the Team ID format, Team model constraints, or the 32 supplied Team names and regions.
- Running games or implementing the Play Sheet or Rulebook.

## Further Notes

The source text is a sequence of record fragments rather than a complete JSON document. The table above transcribes its values; it is the data contract for this spec. This spec does not itself populate the database.

## Comments

- 2026-11-25: Resolved retroactively. Implemented in 49faf6c, 9a93a5f; `npm test` passes (8/8).
