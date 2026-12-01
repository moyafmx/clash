# Record direct dropback fumble loss and own-recovery advance

Status: resolved

Depends on: ../event-yards/spec.md.
Related: ../tackle-assist/spec.md.
Source: Request 5 in ../legacy-translation-fixes/requests.md.

## Direct dropback fumble distance

For snap → dropback → fumble in Pass and Two Point Conversion, fumble Event Yards is a required whole number from −10 through −2 inclusive. It measures from the line of scrimmage to the fumble spot. Sack-fumbles retain their existing rule: the sack records the loss, counted once. Other fumble distances remain unchanged.

## Own-team recovery advance

Apply the same fumbleRecovered meaning in every existing occurrence, including Rush, Pass, Two Point Conversion, Punt, and Field Goal. Own-team means the Team that committed the immediately preceding fumble, including the defending Team during a return.

fumbleRecovered retains no Main Player and records the recovering Player as Related Player. Its Event Yards is a required nonnegative whole number measuring that Player's advance from the recovery spot. Zero means no advance. Separate loose-ball travel remains omitted.

Positive advance permits named tackleInbounds, tackleOutbounds, playerOutbounds, or a scoring ending. Subsequent movement and ending Events identify the recovering Player as carrier. Tackles identify an opposing tackler and may have an assist. Zero advance may use either the existing playerless tackleInbounds marker or an ordinary named ending. Playerless tackles cannot have assists.

Advance cannot exceed the distance from the recovery spot to the opposing goal line. Reaching that line requires a scoring outcome; stopped endings remain short of it. Safeties after own-team recovery remain excluded; reject sequences requiring them.

An advancing own-team recoverer may fumble again, retaining the maximum of two fumbles per Play. A second own-team recovery may advance but cannot produce a third fumble.

fumbleLost rules remain unchanged, including restrictions on returns after a second fumble and special-teams branches.

## Conversion outcomes

An offensive own-team recovery on Two Point Conversion may advance and succeed. Reaching the opposing goal line ends with fumbleRecovered → twoPointConversionGood, without a touchdown Event. Stopped endings append twoPointConversionFailed after the tackle or playerOutbounds Event. Zero advance may retain a playerless tackle before failure. Another fumble is allowed within the two-fumble limit. Opponent recovery still ends in failure without a return.

## Play Yard Gain and Rulebook responsibility

Rush and Pass Play Yard Gain remains net recorded movement in the starting Possession Team's direction. Include direct dropback fumble loss and own-recovery advance with the appropriate direction. A loss of 8 followed by an own-recovery advance of 9 gives +1.

Do not change Play Yard Gain rules for other Play Types. Two Point Conversion and Punt retain null; Field Goal retains its existing good-kick and miss or block rules.

Do not introduce a cross-record field-position equality check. The Rulebook determines Game State, and penalties can cause awarded position to differ from recorded movement. This supersedes the source request's demand for equality with the next Game State.

## Acceptance

- Exercise range endpoints and invalid direct-fumble distances; confirm sack loss is counted once.
- Exercise zero and positive recovery advance, named and playerless endings, goal-line bounds, scoring, and excluded safeties.
- Exercise recovery by the defending Team, another fumble after own recovery, and advance after a second own recovery. Reject a third fumble.
- Exercise conversion success, stopped failure, and opponent-recovery failure with unchanged null Play Yard Gain.
- Exercise Punt and Field Goal own-recovery advances with unchanged Play Yard Gain rules and unchanged fumbleLost branches.

## Scope and completion

This spec changes the new model. Legacy data may supply test scenarios, but translator changes and fidelity reporting are out of scope. Intentional simplifications do not require fidelity-loss reporting.

Apply affected meaning and rules consistently across GLOSSARY.md, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL, and JSON. Keep definitions in the glossary and detailed constraints in the design docs. Bump edited design document versions and add revision-history rows. Preserve historical documents and existing revision-history entries. Update affected fixtures and regenerate exported examples.

Implementation verification includes representative accepted and rejected records, npm run check, and regenerated examples. Use test/support/game-fixtures.ts for completed Game examples. Rebuild the local database if schema or seeds change, following docs/agents/domain.md. Resolve the spec only when implementation and its required checks are complete.

## Comments

2026/12/01: Drafted from the grill-with-docs interview in ../legacy-translation-fixes/requests.md. The user confirmed the complete agreement in Q24. Alignment is complete. No implementation is included.

2026/12/01: Implemented the agreed model changes across affected documentation, TypeScript, SQL, fixtures, and exported JSON/CSV examples. Verified with npm run check (93 passing tests), 181 examples validated in real in-memory DuckDB and exported, and the persistent seed database rebuilt with the new schema. Standards review findings were fixed; Spec review has no remaining findings. No translator changes or cross-record movement equality check were added.

Commit isolation check: npm run check also passes with 86 tests on the proposed commit snapshot, without the unrelated preexisting working-tree changes. The shared workspace passes 93 tests.
