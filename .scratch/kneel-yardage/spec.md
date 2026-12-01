# Record kneel losses

Status: resolved

Depends on: ../event-yards/spec.md.
Source: Request 4 in ../legacy-translation-fixes/requests.md.

## Agreed behavior

In Rush's snap → kneel branch, kneel Event Yards is exactly −1 or −2. Play Yard Gain equals that value. Zero and every other distance are invalid. Kneel remains the ending Event, without a tackle.

Reject a kneel whose loss reaches or crosses the offense's own goal line. Kneel safeties remain excluded. The Rulebook determines resulting Game State; do not add an equality constraint between recorded movement and the next Game State's field position.

## Acceptance

- Accept −1 and −2 when field position allows the loss.
- Reject zero, other distances, and losses reaching or crossing the offense's own goal line.
- Remove current zero-for-simplicity rules from active documentation and validation.

## Scope and completion

This spec changes the new model. Legacy data may supply test scenarios, but translator changes and fidelity reporting are out of scope. Intentional simplifications do not require fidelity-loss reporting.

Apply affected meaning and rules consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep definitions in the glossary and detailed constraints in the design docs. Bump edited design document versions and add revision-history rows. Preserve historical documents and existing revision-history entries. Update affected fixtures and regenerate exported examples.

Implementation verification includes representative accepted and rejected records, npm run check, and regenerated examples. Use test/support/game-fixtures.ts for completed Game examples. Rebuild the local database if schema or seeds change, following docs/agents/domain.md. Resolve the spec only when implementation and its required checks are complete.

## Comments

2026/12/01: Drafted from the grill-with-docs interview in ../legacy-translation-fixes/requests.md. The user confirmed the complete agreement in Q24. Alignment is complete. No implementation is included.

2026/12/01: Implemented the agreed model changes across affected documentation, TypeScript, SQL, fixtures, and exported JSON/CSV examples. Verified with npm run check (93 passing tests), 181 examples validated in real in-memory DuckDB and exported, and the persistent seed database rebuilt with the new schema. Standards review findings were fixed; Spec review has no remaining findings. No translator changes or cross-record movement equality check were added.

Commit isolation check: npm run check also passes with 86 tests on the proposed commit snapshot, without the unrelated preexisting working-tree changes. The shared workspace passes 93 tests.
