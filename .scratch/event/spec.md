# Implement the core Event logical model

Status: resolved

## Problem Statement

Clash records Plays and Game States but does not yet implement the ordered Events belonging to a Play. Application code needs to identify, order, validate, persist, and serialize these records without prematurely defining specific Events or their additional details.

## Solution

Implement the five-field core Event model in TypeScript, SQL, and JSON, in that order. Keep Events separate from Play records and link them through the Game and Play identity. Preserve stable Event identity independently of order and validate complete Play/Event batches.

## User Stories

1. As a simulation developer, I want each Event to identify its Game and Play so that it belongs to exactly one unit of action.
2. As a data reader, I want each Event to have a stable identity so that changes to its position do not make it a different Event.
3. As a simulation developer, I want Event IDs to permit gaps so that inserting or removing Events does not require renaming existing Events.
4. As a data reader, I want explicit consecutive Event order so that I can reconstruct the sequence within a Play.
5. As a data reader, I want an Event Name so that the record names what occurred.
6. As an application developer, I want surrounding name whitespace removed so that formatting differences do not create inconsistent stored values.
7. As an application developer, I want camelCase names validated so that names follow a consistent spelling convention.
8. As an application developer, I want every complete Play to have at least one Event so that the record satisfies its conceptual relationship.
9. As an application developer, I want orphan Events rejected so that no Event refers to a missing Play.
10. As an application developer, I want duplicate Event identities and order positions rejected so that individual Events and their sequence are unambiguous.
11. As an application developer, I want ordering gaps detected when a batch is complete so that the stored sequence starts at one and remains consecutive.
12. As an application developer, I want to record a Play and its Events together so that complete-batch validation can check their relationship.
13. As an application developer, I want flat JSON rows so that the text and SQL representations match.
14. As a maintainer, I want real database and JSON round trips so that every field survives storage and retrieval.
15. As a maintainer, I want recognized names and additional details left open so that this shared record can be implemented before specific Event behavior is designed.

## Implementation Decisions

- Follow the current glossary and models. Use Event and Event Name as the domain terms. Do not introduce an Event Type entity or a classification hierarchy.
- Extend the existing public model parsing and row mapping boundaries. Use the existing validated Game and Play identity types and distinct validated EventId and EventName types.
- All five fields are required: gameId, playId, eventId, eventOrder, and eventName. None permits null. Additional Event data is deferred.
- Composite identity is Game ID plus Play ID plus Event ID. Event IDs are positive integers assigned within a Play, with no fixed-width format. Their values can have gaps and remain independent of Event order.
- eventOrder is a positive integer that is unique and consecutive from one within its Play. Do not require Event ID to equal order or sort Events by ID. Numeric values must fit the chosen SQL integer storage type.
- Event Name parsing trims surrounding whitespace, then requires one to sixty ASCII characters matching a lowercase first letter followed by letters or digits. Preserve internal capitalization such as possessionChange. Reject empty or whitespace-only names, uppercase first letters, internal spaces, underscores, punctuation, and overlength values. Do not silently lowercase names. A recognized-name catalogue is outside this slice.
- Events remain separate records linked to their Play by Game and Play IDs. Every Event belongs to exactly one existing Play; every complete Play has one or more Events. The final Game State marker 999 is not a Play and cannot own Events.
- Validate a complete batch for missing Plays, Plays without Events, duplicate Event identities, duplicate order positions, and nonconsecutive ordering. Match the full composite identities; matching counts or equal Play numbers in different Games do not establish a relationship.
- Play and Event records are normally recorded together. A parent Play may be inserted before its Events; check group completeness after the batch rather than after each individual insert. Do not build a simulator or a new lifecycle subsystem to supply these records.
- Add the generated table fact_events, with Game and Play reference types matching existing tables, integer Event ID and order columns, and varchar(60) for Event Name. Do not seed generated Events as a fixed dimension.
- SQL primary key is Game ID plus Play ID plus Event ID. A composite foreign key references the existing Play primary key. A separate unique key enforces Game ID plus Play ID plus Event order. Positive-integer checks and non-null constraints apply as agreed.
- Enforce camelCase and normalized name storage in SQL with a full-string pattern and explicit character-length constraint. The explicit length check is required on the selected engine even if its varchar length is not enforced. SQL rejects untrimmed names; TypeScript parsing performs trimming.
- Preserve database portability and the existing DuckDB engine. Prefer ANSI SQL and the established PostgreSQL-compatible conventions when a specific dialect is necessary. Do not switch engines.
- Add SQL complete-batch validation for at least one Event per Play and consecutive ordering. Given positive, unique order values, compare each Play's Event count, minimum order, and maximum order; report empty groups and gaps. Foreign keys independently reject orphan Events.
- Integrate the Event batch check with the existing database validation command and rebuild validation, preserving the existing Play/Game State audit. Low-level Play-only checks can remain scoped to their stated relationship; the complete database validation command must include Events.
- JSON uses game_id, play_id, event_id, event_order, and event_name as a flat row object. All five keys are present, numeric fields remain numbers, and the Event Name value retains its camelCase spelling. Interpret sequence from Event order rather than row-return order.

## Testing Decisions

- Reuse the approved public parsing and row mapping boundaries through the actual schema in an in-memory DuckDB, then JSON serialization and parsing. Extend existing test infrastructure rather than adding a new harness or mocking persistence.
- Good tests verify accepted or rejected external inputs, observable relationship validation, and field preservation. Do not assert private helpers or reproduce implementation logic as the expected value.
- Existing prior art is the public Team/Player/Game/Play/Game State parsers, real DuckDB round trips, complete-batch relationship audit, and shared gameplay fixture builder.
- Verify all five Event fields survive TypeScript, SQL, and JSON round trips. Use Events whose IDs have gaps and whose ID order differs from Event order to prove the two are independent.
- Verify allowed camelCase values and trimming. Reject missing or null fields, invalid reference formats, nonpositive or fractional numeric values, whitespace-only names, uppercase initial letters, spaces, underscores, punctuation, and names beyond sixty characters. Exercise name lengths one and sixty and valid numeric storage boundaries.
- Verify identity uniqueness is scoped to Game and Play: the same Event ID may occur in different Plays, including equal Play numbers in different Games. SQL must reject duplicate composite identities and duplicate order values in the same Play.
- Verify SQL rejects Events for missing Plays and the reserved marker 999. Verify the parent Play can be inserted followed by its Events before the complete batch is validated.
- Test complete-batch acceptance of one or several Events per Play with consecutive order from one. Reject a Play without Events, order starting above one, internal gaps, duplicate Event identities or order positions, and cross-Game mismatches. Empty data is valid only when there are no Plays needing Events.
- Extend complete gameplay test data with syntactically valid illustrative Event Names and at least one Event per Play where complete database validation is exercised. Do not treat test names as an approved catalogue or enforce Play-Type-specific Event sequences.
- After schema changes, rebuild the local database. Run the required source, formatting, type, document, and full test checks. Report the actual database engine used; do not claim PostgreSQL execution unless performed.

## Out of Scope

Recognized Event Name catalogue, additional Event details or payloads, allowed Event sequences by Play Type, first-Snap enforcement, Event generation, random rolls, Play Type scripts, Rulebook interpretation, Play Sheet selection, formations, participating Players, and new Team/Player/Game/Play/Game State semantics. Do not introduce arbitrary JSON payload storage to stand in for the deferred Event details.

## Further Notes

The agreed Event definition is recorded in glossary version 0.5, conceptual model version 0.11, and logical model version 0.16. These documents reflect the design; Event remains unimplemented until this spec is built. The existing Play and Game State implementations are available and should be reused. The local tracker status is ready-for-agent; ticket breakdown and implementation are separate follow-up work.

## Comments

Implemented the five-field Event model, complete-batch Play/Event validation, DuckDB constraints and audit, and flat JSON mapping. Shared gameplay examples now include illustrative Events and pass complete database validation after round trips. All three tickets are complete. Verification: `npm run check` passed all 50 tests and source, formatting, type, and document checks; actual DuckDB rebuild and `npm run db:validate` passed. Standards and spec reviews reported no findings. Per the user's instruction, implementation remained on the current branch without creating an integration branch or worktrees.
