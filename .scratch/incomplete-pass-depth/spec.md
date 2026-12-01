# Record intended depth on incomplete passes

Status: resolved

Depends on: ../event-yards/spec.md.
Source: Request 2 in ../legacy-translation-fixes/requests.md.

## Agreed behavior

For Pass and Two Point Conversion, passIncomplete.eventYards records intended throw depth from the line of scrimmage toward the Possession Team's opposing goal line. Accept any signed whole number representable by the existing integer storage type, or null. Do not add a field-position cap. Throws into the end zone are included. Negative means behind the line, zero means at the line, and null means unknown.

This distance is not ball-carrier movement and must not contribute to net movement. An incomplete Pass retains zero Play Yard Gain. Two Point Conversion retains null Play Yard Gain. No other Event's distance rules change in this request. Separate air yards and yards after catch for completed passes are out of scope.

## Acceptance

- Validate positive, negative, zero, and unknown depth in both Play Types, and reject fractional values.
- A nonzero incomplete depth does not alter Play Yard Gain or count as ball movement.

## Scope and completion

This spec changes the new model. Legacy data may supply test scenarios, but translator changes and fidelity reporting are out of scope. Intentional simplifications do not require fidelity-loss reporting.

Apply affected meaning and rules consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep definitions in the glossary and detailed constraints in the design docs. Bump edited design document versions and add revision-history rows. Preserve historical documents and existing revision-history entries. Update affected fixtures and regenerate exported examples.

Implementation verification includes representative accepted and rejected records, npm run check, and regenerated examples. Use test/support/game-fixtures.ts for completed Game examples. Rebuild the local database if schema or seeds change, following docs/agents/domain.md. Resolve the spec only when implementation and its required checks are complete.

## Comments

2026/12/01: Drafted from the grill-with-docs interview in ../legacy-translation-fixes/requests.md. The user confirmed the complete agreement in Q24. Alignment is complete. No implementation is included.

2026/12/01: Implemented the agreed model changes across affected documentation, TypeScript, SQL, fixtures, and exported JSON/CSV examples. Verified with npm run check (93 passing tests), 181 examples validated in real in-memory DuckDB and exported, and the persistent seed database rebuilt with the new schema. Standards review findings were fixed; Spec review has no remaining findings. No translator changes or cross-record movement equality check were added.

Commit isolation check: npm run check also passes with 86 tests on the proposed commit snapshot, without the unrelated preexisting working-tree changes. The shared workspace passes 93 tests.
