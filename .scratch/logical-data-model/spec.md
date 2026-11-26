# Implement initial logical data model for teams, games, and players

**Status:** resolved

> Historical GitHub spec #1. The current logical data model and local SQL ticket supersede its PostgreSQL-engine and Team short-name change assumptions.

## Problem Statement

Clash needs a consistent, validated representation of Simulated Teams, SimGames, and Players before larger game records and simulation behavior can be built. The logical data model describes this initial slice, but the repository does not yet provide the corresponding application model, row mapping, or database constraints.

## Solution

Provide TypeScript representations and validated data boundaries for Simulated Teams, SimGames, and Players, with PostgreSQL tables and JSON row representations matching the logical data model. Preserve domain identities and enforce the model's constraints without adding simulation behavior or expanding the slice.

## User Stories

1. As a simulation developer, I want each Simulated Team to have a stable ID, so that its short name can change without changing its identity.
2. As a simulation developer, I want each team to have a unique, validated short name, so that its real-life counterpart can be identified consistently.
3. As a data maintainer, I want to store fewer than 32 teams while a dataset is being prepared, so that incomplete data remains valid.
4. As a simulation developer, I want each SimGame to have its own stable ID, so that games remain distinct from their teams.
5. As a simulation developer, I want each SimGame to reference a distinct home and away team, so that it represents a contest between two teams.
6. As a data maintainer, I want game team references to point to existing teams, so that games cannot refer to missing teams.
7. As a simulation developer, I want each Player to have a stable ID and a current team, so that a team change does not change the Player's identity.
8. As a data maintainer, I want different Players to be able to share a name, so that names are not treated as identities.
9. As a simulation developer, I want every Player's Position, Detailed Position, and Player Unit to form a valid combination, so that the Player's assignment is unambiguous.
10. As a simulation developer, I want a long snapper represented as OL / LS / kicking, so that the position and unit follow the domain model.
11. As a simulation developer, I want a Player's injury status recorded, so that the model distinguishes healthy and injured Players.
12. As a simulation developer, I want each Player's age and all 21 Base Ratings validated, so that the model contains usable values.
13. As a data importer, I want external JSON rows validated before they become domain values, so that invalid external data is rejected at the boundary.
14. As a data importer, I want JSON and database row names mapped to TypeScript names, so that data can move between representations without losing values.
15. As a database user, I want primary keys, unique constraints, foreign keys, and checks enforced, so that invalid rows and broken team references are rejected.
16. As an application developer, I want ID collisions rejected and ID selection owned by the application, so that identities are not silently overwritten.
17. As a future developer, I want this slice limited to the documented data, so that game simulation behavior can be developed separately.

## Implementation Decisions

- Scope the model to Simulated Teams, SimGames, and Players. Use the logical data model as the source of truth for the exact TypeScript types, JSON fields, SQL schema, and position combinations.
- Represent IDs and domain-constrained primitive values with branded TypeScript types. Validate external JSON and database rows before treating their values as branded; TypeScript declarations alone do not validate runtime data.
- Assign IDs in the application: Team IDs run from `tm01` through `tm32`; SimGame IDs from `sg0001` through `sg9999`; Player IDs from `pl1000` through `pl9999`. Reject collisions; the database does not generate IDs. The finite formats do not imply allocation or reuse policy beyond choosing an available ID.
- A Simulated Team has a unique two- or three-letter uppercase short name and a stable Team ID. The dataset is expected to contain 32 teams but need not always contain every team.
- A SimGame references distinct existing home and away teams by ID. A Player references one existing current team; no transfer history or separate NFL Team or NFL Player ID is introduced.
- Implement the exact documented union of valid Position, Detailed Position, and Player Unit combinations, including OL / LS / kicking. Player names are required, nonblank, at most 60 characters, and need not be unique. Injury status is healthy or injured. Age is a nonnegative whole number that fits PostgreSQL integer storage; no domain-specific maximum is added.
- Require all 21 named Base Ratings as integers from 0 through 100. Height (`hgt`) is a rating, not a physical height measurement.
- Match the documented PostgreSQL primary keys, unique constraints, foreign keys, and checks, including restricted changes or deletion of referenced team IDs. Preserve the schema's column names, types, limits, and rating fields.
- Map snake-case JSON and SQL row fields to camel-case TypeScript fields and group the 21 flat rating columns into `baseRatings`; map in the other direction without losing data. Team references remain IDs rather than embedded objects. Player JSON ratings and age are numbers; identifier and textual fields are strings.
- Enforce referential integrity and uniqueness against database context rather than claiming a single JSON object can establish them. Reject equal home and away team IDs at an appropriate boundary and enforce the database constraint.

## Testing Decisions

- Test observable behavior at the public model validation and row mapping boundary. Assert acceptance, rejection, and resulting values rather than private functions or implementation structure. Leave the approach to testing PostgreSQL constraints open for implementation.
- Cover valid and invalid boundary values for all ID formats, uppercase short names, names, ages, all ratings, injury statuses, and the documented Position / Detailed Position / Player Unit combinations, including LS. Check missing fields, wrong JSON types, and representative malformed external rows.
- Exercise JSON/TypeScript and database-row mappings in both directions, including all 21 ratings, and confirm ID stability across a team rename and a Player's team change.
- Verify the documented PostgreSQL constraints, including rejection of duplicate IDs and short names, missing team references, identical game teams, invalid field values and position combinations, and changes or deletion of referenced team IDs. Verify that a partial team dataset is accepted; choose the test environment during implementation.
- The repository has no existing implementation or test suite to reuse; introduce only the test infrastructure needed for these behavioral checks.

## Out of Scope

- Drives, Plays, Events, Game States, game execution, Play Type scripts, Rulebook behavior, and Play Sheet selection.
- Additional Simulated Team and Player details, returner roles, transfer history, separate NFL identities, and seed datasets.
- Requiring exactly 32 stored teams, generating IDs in the database, or choosing a new ID format beyond the documented ranges.
- APIs, user interfaces, and simulation features not specified by the logical model.

## Further Notes

The conceptual model describes the wider game record; this spec implements only the explicitly defined logical-data-model slice. The logical model is a draft, and its PostgreSQL and JSON sections provide the precise field-level contracts; the numeric Player fields in its JSON example clarify that its general sentence saying JSON values are strings does not apply to age and ratings.

## Comments

- 2026-11-25: Resolved: all three tickets resolved.
