# Implement TypeScript domain model and validation

**Status:** resolved
**Blocked by:** None
**Source:** former GitHub issue #2

> The logical data model supersedes the earlier requirement to change a Team short name.

## Parent

Part of #1.

## What to build

Provide TypeScript domain representations and validation for Simulated Teams, SimGames, and Players, following the logical data model.

## Acceptance criteria

- [ ] Model each entity and use branded IDs and constrained values as documented; IDs remain stable when a Team's short name or a Player's Team changes.
- [ ] Validate ID ranges, Team short names, distinct home and away Team IDs, names, ages, injury statuses, all 21 Base Ratings, and valid Position / Detailed Position / Player Unit combinations, including OL / LS / kicking.
- [ ] Reject invalid values before treating external data as branded; cover valid and invalid boundaries with behavior-focused tests.
- [ ] Leave JSON row mapping to the JSON ticket and database-wide referential integrity and uniqueness to the SQL ticket. Do not add simulation behavior.

## Blocked by

None (can start immediately).

## Comments

- 2026-11-25: Resolved retroactively. Implemented in 98b525f; `npm test` passes (8/8).
