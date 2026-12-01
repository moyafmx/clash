# Record a second tackler

Status: resolved

Depends on: ../event-yards/spec.md.
Source: Request 3 in ../legacy-translation-fixes/requests.md.

## Agreed behavior

Add tackleAssist as an optional Event immediately before a named tackleInbounds or tackleOutbounds in every branch allowing such a tackle. This includes sacks, returns, tackles before safety outcomes, and conversions. It is never the first or last Event and has neither boundary marker.

Its Main Player is the following tackle's carrier. Its Possession Team matches that tackle. Its Related Player is an opposing tackler distinct from the following tackle's Related Player. Event Yards is null.

Allow at most one assist per tackle. This intentionally limits representation to two tacklers. No fidelity-loss report is needed. Playerless tackles never permit assists, regardless of their Play Type or reason. Two solo tackles ending separate actions do not imply a shared tackle.

Describe the optional insertion rule once in the branch catalogue instead of duplicating every branch. Examples must demonstrate and exercise the insertion.

## Acceptance

- Accept an assist immediately before a matching named tackle.
- Reject duplicate tacklers, mismatched carriers or possession, non-opponent assistants, non-null distance, misplaced assists, assists before playerless tackles, and multiple assists before one tackle.
- Preserve the final tackle or following outcome as the Play End.

## Scope and completion

This spec changes the new model. Legacy data may supply test scenarios, but translator changes and fidelity reporting are out of scope. Intentional simplifications do not require fidelity-loss reporting.

Apply affected meaning and rules consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep definitions in the glossary and detailed constraints in the design docs. Bump edited design document versions and add revision-history rows. Preserve historical documents and existing revision-history entries. Update affected fixtures and regenerate exported examples.

Implementation verification includes representative accepted and rejected records, npm run check, and regenerated examples. Use test/support/game-fixtures.ts for completed Game examples. Rebuild the local database if schema or seeds change, following docs/agents/domain.md. Resolve the spec only when implementation and its required checks are complete.

## Comments

2026/12/01: Drafted from the grill-with-docs interview in ../legacy-translation-fixes/requests.md. The user confirmed the complete agreement in Q24. Alignment is complete. No implementation is included.

2026/12/01: Implemented the agreed model changes across affected documentation, TypeScript, SQL, fixtures, and exported JSON/CSV examples. Verified with npm run check (93 passing tests), 181 examples validated in real in-memory DuckDB and exported, and the persistent seed database rebuilt with the new schema. Standards review findings were fixed; Spec review has no remaining findings. No translator changes or cross-record movement equality check were added.

Commit isolation check: npm run check also passes with 86 tests on the proposed commit snapshot, without the unrelated preexisting working-tree changes. The shared workspace passes 93 tests.
