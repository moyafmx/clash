# Implement the Game State logical model

Status: resolved

## Problem Statement

Clash defines Game State in its domain documents but cannot yet validate, store, or serialize it through the implemented data model. Simulation code needs a self-contained record of the situation before each Play and a final record for each completed Game.

## Solution

Implement the confirmed Game State model in TypeScript, SQL, and JSON, in that order. Integrate it with the existing parsing, row mapping, and database schema. Preserve all 16 agreed fields and enforce the documented division between database constraints and contextual application validation.

## User Stories

1. As a simulation developer, I want an initial Game State for each Play so that Play selection can use a complete situation.
2. As a simulation developer, I want a final Game State so that a completed Game has one identifiable final record.
3. As a data reader, I want home and away Team IDs repeated in each state so that I can interpret it without joining to its Game.
4. As a data reader, I want possession, scores, and timeouts in the state so that I can understand both Teams' situation.
5. As a simulation developer, I want explicit down and distances so that the situation supports Play selection.
6. As a simulation developer, I want null down and first-down distance for kickoffs and conversions so that inapplicable values are unambiguous.
7. As a simulation developer, I want remaining Clock seconds and status so that I can distinguish running, stopped, and expired Clocks.
8. As a simulation developer, I want the Rulebook to supply period-length limits so that the data model does not hard-code those rules.
9. As a data reader, I want state identity to combine Game and Play so that I can locate the state for a specific Play.
10. As a data reader, I want a separate matching sequence so that each state carries its order explicitly.
11. As a data reader, I want the reserved value 999 to identify the final state so that I can recognize completion without a separate Boolean.
12. As an application developer, I want invalid values and inconsistent relationships rejected so that stored states remain usable.
13. As an application developer, I want flat snake-case JSON rows so that serialized values map directly to SQL.
14. As an application developer, I want explicit JSON nulls so that every representation carries the complete field set.
15. As a maintainer, I want actual database round trips so that serialization and persistence preserve state meaning.

## Implementation Decisions

- Follow the current glossary, conceptual model, and logical model. Team IDs are the legible natural keys, such as CLE and NE; Game IDs use the existing gm format. Respect the legibility and natural Team key ADRs.
- Add GameState to the existing model boundary and add its row type and bidirectional mapping to the existing row boundary. Follow the existing parse-from-unknown and validated primitive conventions.
- The fields are gameId, playId, gameStateSequence, homeTeamId, awayTeamId, hasPossessionTeamId, homeScore, awayScore, homeTimeouts, awayTimeouts, down, yardsToDown, yardsToGoal, period, clockSecondsRemaining, and clockRunStopStatus.
- All fields are required. Only down and yardsToDown permit null. All numeric values are integers.
- The composite primary key is Game ID and Play ID. Ordinary Play IDs are numbers 1–998 within a Game. The reserved Play ID 999 represents its final state and has no associated Play. Do not add a standalone Game State ID.
- Store gameStateSequence separately and require it to equal playId, including 999 for the final state.
- Home and away Teams must be distinct and match the referenced Game. Possession must identify one of those Teams. Initial kickoff possession belongs to the receiving Team.
- Scores are nonnegative integers. Remaining timeouts are integers from 0 to 3.
- Down is 1–4 when present. Down and yardsToDown must either both be null or both be present. They are null for kickoff, extra-point, two-point conversion, and final states.
- yardsToGoal is an integer from 0 to 100, measured to the defending Team's goal line. Non-null yardsToDown is positive and no greater than yardsToGoal.
- Period is Q1, Q2, Q3, Q4, or OT.
- Clock is the Game Clock. clockSecondsRemaining is a nonnegative integer. clockRunStopStatus is running, stopped, or expired. Expired requires zero seconds; running and stopped require positive seconds.
- Initial states for ordinary Plays require positive seconds and running or stopped status. Final states require zero seconds, expired status, and null down and yardsToDown; they retain final possession and field position. Completion is derived from the reserved Play ID rather than a Boolean.
- Incomplete Games have no final state; completed Games have exactly one. Do not store intermediate end-of-Play states. The Rulebook calculates those, and time may run before the next Play's initial state.
- Add fact_game_states as a simulation-generated fact table. Use integer numeric columns, varchar(2) for period, varchar(7) for Clock status, and existing reference string types for Game and Team IDs.
- SQL enforces identity, sequence equality, Game and Team consistency, possession, numeric ranges, paired nulls, period values, and initial/final Clock rules. Use a composite Game/Team reference with a supporting unique key on Games, or an equivalent database-enforced relationship.
- Application validation handles ordinary Play existence in the same Game, the 999 reference exception, Play-Type-specific nulls, completion context, and Rulebook period-length limits. No Play persistence model currently exists: provide the smallest explicit contextual boundary necessary to supply these facts, without implementing Play or Rulebook behavior.
- Preserve portability: initial persistence uses the project's current DuckDB engine; prefer ANSI SQL and PostgreSQL when dialect-specific syntax is necessary. Do not switch database engines. Declare supporting constraints in the table creation schema when ALTER TABLE support is insufficient.
- JSON is a flat SQL-row representation with snake-case keys and explicit nulls. The same 16 fields must survive conversion in both directions. Generated Game States are not fixed seed dimensions.

## Testing Decisions

- Proposed main seam: the existing public parsing and row conversion boundaries through a real in-memory DuckDB using the actual schema, followed by JSON serialization and parsing. Prefer extending the existing round-trip coverage over adding a new testing framework or simulation harness.
- Test observable acceptance, rejection, and value preservation, rather than private helper calls or internal implementation structure.
- Existing prior art is the Team/Game/Player round-trip coverage, model parsing checks, and row mapping checks using the native Node test runner and in-memory DuckDB.
- Verify ordinary initial states, kickoff/conversion nulls, final state 999, and retained possession and field position survive a full round trip.
- Verify rejection of duplicate composite keys, sequence mismatches, missing Games, mismatched copied Teams, invalid possession, fractional or out-of-range numeric values, partial null pairs, invalid Periods, invalid Clock statuses, zero initial Clocks, and invalid final-state Clocks or down values.
- Exercise boundaries: Play numbers 1 and 998, final marker 999, down 1 and 4, timeouts 0 and 3, yardsToGoal 0 and 100, and invalid neighboring values. Respect cross-field validity when constructing fixtures.
- Check missing ordinary Plays and wrong-Game Play associations at the contextual application boundary. A final state must not require a fictitious Play 999. Check Play-Type-specific nulls, completion context, and supplied period limits at that boundary.
- Run the project's required checks and rebuild the local database when the implementation changes its schema. Do not claim PostgreSQL execution unless it is actually performed.

## Out of Scope

Implementing Play generation, Play Type scripts, Play Sheet selection, Rulebook algorithms, Drive/Play/Event persistence, multiple overtime periods, real-world elapsed time, end-of-Play snapshot storage, a separate completion Boolean, new identity formats, and changes to existing Team, Player, or Game semantics. Do not invent a full Game lifecycle or new simulation subsystem to provide contextual validation.

## Further Notes

The confirmed conceptual and logical documents are the source of truth for the decision details. The conceptual model is version 0.9 and the logical model is version 0.13. Schema examples are design artifacts; implementation must enforce their intended behavior on the selected engine. This spec is scoped to Game State, the current feature discussed, rather than reopening the earlier Team and Player work.

## Comments

Implemented Game State parsing and contextual checks, DuckDB persistence, and all 16 JSON row fields with explicit nulls. Play context now derives its initial-state shape from GameState. The existing Play implementation is reused; Rulebook facts remain supplied context. Verification: actual `npm run db:rebuild` passed; `npm run check` passed all 34 tests plus source, formatting, type, and document checks. Standards and spec reviews have no remaining findings after improving the final-state round-trip fixture.
