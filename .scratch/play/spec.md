# Implement the core Play logical model

Status: resolved

## Problem Statement

Clash has agreed how a Play is identified, grouped, timed, and represented, but its implemented model does not yet support Play records. Simulation code needs a validated record that matches its Initial Game State and survives persistence and serialization.

## Solution

Implement the seven-field core Play model in TypeScript, SQL, and JSON, in that order. Use the existing model parsing and row mapping boundaries. Represent Drive as a numbered grouping of Plays, preserving its football boundaries without introducing a Drive entity.

## User Stories

1. As a simulation developer, I want each Play identified within its Game so that I can locate its Initial Game State.
2. As a data reader, I want consecutive Play numbers so that I can follow a Game in order.
3. As a data reader, I want a drive number so that I can group related Plays without a separate Drive record.
4. As a data reader, I want order within each drive group so that I can locate its first and subsequent Plays.
5. As a simulation developer, I want an explicit Play Type so that I know which recipe generated the action.
6. As a simulation developer, I want game-clock duration so that the Rulebook can determine the Clock after the Play.
7. As a simulation developer, I want the Clock status after the Play so that I can determine whether it continues running.
8. As a simulation developer, I want expired status at the end of a Period so that period expiration is explicit.
9. As a simulation developer, I want duration checked against the initial Clock so that a Play cannot consume more game-clock time than remains.
10. As a data reader, I want the kickoff grouped with the receiving Team so that grouping follows the agreed simplified rules.
11. As a data reader, I want conversions grouped with their touchdown so that the scoring sequence stays together.
12. As a data reader, I want a possession-changing Play kept in its starting Team's group so that grouping boundaries remain consistent.
13. As an application developer, I want invalid records and contradictory state relationships rejected so that the record is trustworthy.
14. As an application developer, I want one flat JSON object per SQL row so that text and database representations agree.
15. As a maintainer, I want real database round-trip coverage so that persistence preserves every Play field.

## Implementation Decisions

- Follow the current glossary and conceptual and logical models. Drive is a grouping property, not an entity. Respect existing natural Team keys, star-schema naming, and the legibility ADRs.
- Extend the existing model parsing and row mapping modules. Add a Play type, validation from unknown input, a row representation, and conversions in both directions. Validate at boundaries and reuse existing Game identity conventions.
- The required TypeScript fields are gameId, playId, driveNumber, playOrder, playType, playDurationSeconds, and clockRunStopAfterPlay. None is nullable.
- Composite identity is Game ID and Play ID. Play IDs are integers 1–998, consecutive from 1 across the whole Game. The value 999 remains reserved for a final Game State and never identifies a Play.
- A Play and its Initial Game State are separate records matched by their composite identity. Do not embed the state or duplicate its fields in Play.
- driveNumber is a positive integer, consecutive from 1 within a Game. It groups Plays and is not a foreign key. playOrder is a positive integer, consecutive from 1 within each drive group; it resets when a new group begins. Uniqueness is scoped by Game, drive number, and Play order.
- All Plays in a group have the same possessing Team in their Initial Game States. A kickoff starts the receiving Team's group with receiving-Team possession already assigned. A conversion stays with the touchdown group. For any other possession-changing Play, retain that Play in its starting Team's group and start the next group at the next Play.
- Play Type values are kickoff, pass, run, punt, fieldGoal, extraPoint, twoPointConversion, and kneel. These classify records; scripts remain maintained in code rather than becoming persisted entities.
- playDurationSeconds is a nonnegative integer of game-clock time consumed during the Play. It excludes time between Plays and cannot exceed the initial state's remaining Clock seconds. Zero is valid.
- clockRunStopAfterPlay is running, stopped, or expired. Duration equal to the initial remaining seconds requires expired; otherwise the status must be running or stopped. Clock always means the Game Clock.
- Add the generated fact table fact_plays with primary key Game ID plus Play ID. Use the existing Game reference string type, integers for Play ID, drive number, order, and duration, varchar(18) for Play Type, and varchar(7) for after-Play Clock status.
- SQL enforces required fields, numeric row ranges, valid enumerated values, the Game foreign key, and unique order within a drive group. Application validation enforces consecutive numbering, matching Initial Game States, duration/Clock agreement, common possession, and grouping boundaries.
- Continue the Game State model's application-level ordinary Play-reference validation, exempting final marker 999. Do not introduce a fictitious Play 999 or require it through a foreign key.
- Persist through the project's current DuckDB database. Prefer ANSI SQL and the existing PostgreSQL-compatible conventions where dialect-specific behavior is necessary. Do not switch engines.
- JSON uses the seven snake-case SQL names: game_id, play_id, drive_number, play_order, play_type, play_duration_seconds, and clock_run_stop_after_play. Preserve the camel-case spelling of Play Type values such as fieldGoal.

## Testing Decisions

- Reuse the approach already approved for Game State: public parsing and row conversion through the real schema in an in-memory DuckDB, with JSON serialization and parsing. Extend the existing round-trip seam instead of adding a new harness.
- Test observable acceptance, rejection, and value preservation. Do not assert private helper structure or duplicate implementation logic in tests.
- Prior art is the existing Team/Game/Player round-trip, model validation, and row mapping tests using the native Node test runner and real DuckDB.
- Verify all seven fields survive the complete round trip. Cover the eight allowed Play Types and all three Clock statuses using valid initial-state context.
- Verify SQL rejects missing Games, duplicate composite identities, duplicate order within a Game's drive group, invalid enumerations, nonpositive grouping/order values, negative duration, and Play ID 999. Verify the same Play number may appear in different Games and order 1 may recur in different drive groups.
- Verify parser rejection of fractional numeric fields and malformed or missing inputs. Exercise Play IDs 1 and 998, positive order boundaries, and zero duration.
- Verify contextual validation accepts matched initial states, zero duration with a nonexpired Clock, a Play consuming all remaining seconds with expired status, and valid consecutive groups.
- Verify contextual validation rejects missing or wrong-Game initial states, numbering gaps, sequence/order inconsistencies, duration exceeding the initial Clock, incorrect expired status, mixed possession within a group, and violations of the agreed kickoff, conversion, or possession-change boundaries. Supply only the context needed; do not build a simulator to test this record.
- Game State implementation is a dependency for full contextual integration. Reuse it when available; otherwise use a minimal explicit boundary carrying the agreed state facts and integrate with that implementation without duplicating its complete model.
- Run the existing required project checks for implementation and rebuild the local database after schema changes. Report which engine actually executed the SQL.

## Out of Scope

Event structure or generation, formations, participating Players, Play Sheet selection, Play Type scripts, Rulebook algorithms, a Drive entity or table, new Game State semantics, a simulation UI, and full Game lifecycle implementation. The user will choose the next entity separately.

## Further Notes

The confirmed Play design is recorded in conceptual model version 0.10 and logical model version 0.14. The Game State implementation spec remains a related dependency. This spec records the core Play slice only; the glossary's eventual relationship to ordered Events remains valid but does not require implementing Events here.

## Comments

Implemented the core Play model, contextual validation, real DuckDB persistence, and flat JSON mapping. All three Play tickets are complete. Verification: `npm run db:rebuild` and `npm run check` passed, including 25 tests. Standards review passed; two spec-review findings were fixed and re-reviewed with no remaining blockers. Game State remains a minimal contextual interface until its separate implementation is available.
