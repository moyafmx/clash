# Separate Event Yards from Play Yard Gain

Status: resolved

Source: Request 1 in ../legacy-translation-fixes/requests.md.

## Agreed behavior

Rename Event yardGain to eventYards in TypeScript and Event yard_gain to event_yards in SQL and JSON. Play yardGain and yard_gain retain their names and meaning. This request is a rename only; Event values do not change.

Yard Gain describes the Play's net result. Event Yards describes the distance attributed to an Event's action in its Possession Team's direction. The Play value is not the sum of Event values. Preserve existing per-Event rules, including null values on ordinary good and missed Field Goal Events. Do not generalize all kicks as carrying travel distance.

## Acceptance

- Current Event types, row mappings, validators, storage, and documentation use the new name. Play fields keep the old name. Historical documents and revision history are exempt.
- Separate shared action-distance structures where necessary so Play and Event properties have distinct names.
- Exported examples preserve every Event value under the renamed field.

## Scope and completion

This spec changes the new model. Legacy data may supply test scenarios, but translator changes and fidelity reporting are out of scope. Intentional simplifications do not require fidelity-loss reporting.

Apply affected meaning and rules consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep definitions in the glossary and detailed constraints in the design docs. Bump edited design document versions and add revision-history rows. Preserve historical documents and existing revision-history entries. Update affected fixtures and regenerate exported examples.

Implementation verification includes representative accepted and rejected records, npm run check, and regenerated examples. Use test/support/game-fixtures.ts for completed Game examples. Rebuild the local database if schema or seeds change, following docs/agents/domain.md. Resolve the spec only when implementation and its required checks are complete.

## Comments

2026/12/01: Drafted from the grill-with-docs interview in ../legacy-translation-fixes/requests.md. The user confirmed the complete agreement in Q24. Alignment is complete. No implementation is included.

2026/12/01: Implemented the agreed model changes across affected documentation, TypeScript, SQL, fixtures, and exported JSON/CSV examples. Verified with npm run check (93 passing tests), 181 examples validated in real in-memory DuckDB and exported, and the persistent seed database rebuilt with the new schema. Standards review findings were fixed; Spec review has no remaining findings. No translator changes or cross-record movement equality check were added.

Commit isolation check: npm run check also passes with 86 tests on the proposed commit snapshot, without the unrelated preexisting working-tree changes. The shared workspace passes 93 tests.
