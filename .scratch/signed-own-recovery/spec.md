# Allow signed movement after own-team fumble recovery

Status: resolved

Source: [Confirmed interview decisions](./requests.md).
Supersedes: The nonnegative-only recovery-distance rule in [the earlier resolved spec](../fumble-recovery-advance/spec.md).

## Agreed behavior

Every fumbleRecovered Event records a required signed whole-number Event Yards value for the recovering Player's movement after securing the ball, measured from the recovery spot in that Event's Possession Team's direction. Positive means forward, negative means backward, and zero means no movement. Null remains invalid. Separate loose-ball movement before recovery remains omitted.

Apply this meaning everywhere fumbleRecovered is allowed: Rush, Pass, Two Point Conversion, Punt, and Field Goal, including defending-Team own recoveries and second-fumble recoveries. Own-team still means the Team that committed the immediately preceding fumble. Retain no Main Player and the recovering Player as Related Player on fumbleRecovered.

Rush and Pass Play Yard Gain includes the signed movement in the starting Possession Team's direction. For example, an 8-yard run followed by a 3-yard backward own-recovery movement records +8 on run, −3 on fumbleRecovered, and +5 on the Play. A defending Team losing ground during its own recovery instead increases Play Yard Gain in the starting Team's direction. Other Play Types retain their existing Play Yard Gain rules.

## Endings and bounds

Negative movement uses ordinary named tackleInbounds, tackleOutbounds, or playerOutbounds endings. The recoverer is the carrier; tackles name an opposing tackler and may have one tackleAssist under existing rules. Playerless tackleInbounds remains permitted only for exactly zero recovery movement. Existing named zero-movement endings remain permitted.

A recoverer may fumble again after negative movement, within the existing maximum of two fumbles per Play. A second own recovery may record signed movement but cannot lead to a third fumble.

Recovery safeties remain excluded. With field-position context, reject movement reaching or crossing the recovering Team's own goal line. Preserve the opposing goal-line bound and existing touchdown and conversion scoring rules. Keep fumbleLost branches unchanged.

## Representation and scope

No stored field, TypeScript type, or integer range changes. Event Yards and SQL already support signed integers. No new glossary term is needed; its existing signed-distance definition remains applicable.

Update affected active rules consistently across GLOSSARY.md where meaning requires it, docs/design/CONCEPTUAL-MODEL.md, docs/design/LOGICAL-DATA-MODEL.md, docs/design/PLAY-TYPES.md, TypeScript, SQL documentation, and JSON examples. Replace recovery-specific nonnegative and advance-only wording with signed movement where appropriate. Bump edited design document versions and preserve existing revision-history entries and historical specs.

The Rulebook continues to determine resulting Game State. Do not add a cross-record equality constraint between Play Yard Gain and next Game State field position. Translator changes and legacy fidelity reporting are out of scope.

## Acceptance

- Accept negative recovery movement across all affected Play Types, either Team, and first and second own recoveries.
- Verify starting-Team and defending-Team movement signs and preserve other Play Types' Play Yard Gain conventions.
- Accept named inbounds, forced-outbounds, and playerOutbounds endings after negative movement, including an assisted tackle.
- Reject null and fractional recovery distances, playerless negative-movement endings, recovery safeties, and movement outside existing goal-line bounds.
- Exercise another fumble after backward recovery movement and reject a third fumble.
- Preserve existing zero and positive movement, participant assignments, fumbleLost behavior, and conversion outcomes.
- Verify through public record validation and real DuckDB round trips, regenerate JSON/CSV examples, and run npm run check. Use test/support/game-fixtures.ts for completed Game examples. Rebuild the local seed database if schema or seeds change, following docs/agents/domain.md.

## Comments

2026/12/01: Q1–Q4 accepted through grill-with-docs. The user confirmed the complete agreement in Q5. Alignment is complete. Implementation has not begun.


### Implementation complete — 2026/12/01

Implemented required signed fumbleRecovered Event Yards across all affected Play Types. Backward movement preserves participant assignments, requires named endings, cannot score directly, and may precede another fumble within the two-fumble limit. Goal-line bounds, excluded recovery safeties, zero-only playerless endings, and fumbleLost behavior are retained. Updated active domain docs, SQL commentary, fixtures, and JSON examples while preserving historical specs and revision entries.

Verified with npm run check: 106 passing tests, 17 validated logical-model JSON blocks, and 195 examples validated in real in-memory DuckDB and exported to JSON/CSV. The existing signed SQL integer field needs no structural migration. The seed database was rebuilt after its SQL commentary changed; generated gameplay examples were verified in the separate in-memory database. Standards terminology findings were corrected. Spec review's direct-scoring edge case was fixed with a regression test and rechecked with no remaining findings.
