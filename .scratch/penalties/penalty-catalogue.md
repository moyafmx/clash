# Supported penalty catalogue

Status: resolved

## Purpose

Choose the subset of penalties recorded by the model. Simplicity takes priority over comprehensive NFL coverage. This is a separate design branch of [the penalties request](requests.md); it does not authorize implementation.

## Decisions

- Do not include every possible NFL penalty.
- Start catalogue review with all 31 legacy foul names, not a proposed smaller starting set. Inclusion, exclusion, or consolidation decisions follow from that baseline.
- For Player fouls, retain unsplit foul types and derive the fouling Team from the named Player.
- Split into offensive/defensive variants only for Team fouls without an assigned Player where the foul type otherwise leaves the Team ambiguous. Supported Team fouls and their values are listed below.
- Supported unnamed Team-foul values: `offensiveDelayOfGame`, `defensiveDelayOfGame`, `offensiveTooManyMenOnField`, `defensiveTooManyMenOnField`, and `offensiveIllegalFormation`. The offensive qualification on unnamed illegal formation is explicit even though only the offensive case is supported. Named-Player fouls retain unsplit names.
- `unsportsmanlikeConduct` requires a named Player. Coach and staff misconduct is excluded.
- Retain eight distinct named-Player foul types: Holding, Pass interference, Unnecessary roughness, Illegal block in the back, Roughing the passer, Illegal use of hands, Face mask, and Illegal contact. Player identity determines the fouling Team; these types remain unsplit.
- Simplify six legacy names into four categories: `falseStart`; `neutralZoneInfraction` (Neutral zone infraction and Encroachment); `offsides`; `illegalMotion` (Illegal motion and Illegal shift). Cases adjudicated as false starts use `falseStart`. Preserve the distinction between pre-snap stoppages and fouls allowing action to proceed; adjudication/generation remains outside scope.
- Merge Taunting into `unsportsmanlikeConduct`; both require a named Player. Do not retain a separate taunting category.
- Retain separate `ineligibleReceiverDownfield` (legacy Ineligible receiver downfield, all 17 rows in pass contexts) and `ineligibleKickingPlayerDownfield` (legacy Ineligible man downfield, all 11 rows in punt contexts). Both require named Players. Both have five-yard penalties, but passing and kicking restrictions differ.
- Merge Lowering the head to initiate contact, Horse collar tackle, and Tripping into `unnecessaryRoughness` as an explicit simplification. Drop the subtype while preserving recorded enforcement on `penaltyAccepted`; do not claim all detailed NFL conditions are identical.
- Merge Chop block, Illegal blindside block, Illegal low block, Clipping, and Illegal crackback block into `illegalBlock` as an explicit simplification. Preserve the distinct ten-yard Illegal block in the back category; the merged blocking fouls carry fifteen yards before enforcement adjustments.
- Retain `illegalSubstitution`, requiring a named Player; keep it separate from too many players. All three legacy cases name a Player and carry five yards.
- Retain `illegalTouching`, requiring a named Player and limited to the originally ineligible offensive Player's forward-pass touching foul. Both legacy cases name offensive linemen in passing sequences and carry five yards. Kick-touching violations are outside this category.

All 31 legacy foul names now have an agreed category, including the explicit simplification merges. No legacy name has been excluded outright; coach/staff misconduct and kick-touching variants remain outside the agreed scope. The parent specification records the agreed model constraints; implementation must use consistent canonical spellings across representations.

## Evidence

The legacy files under `tmp/old-school/results/week-*/*.json` contain 31 distinct `penaltyName` values. Counts below count named penalty rows, not distinct Plays, and do not distinguish offense from defense.

| Legacy name | Rows |
|---|---:|
| Holding | 956 |
| False start | 601 |
| Pass interference | 350 |
| Unnecessary roughness | 225 |
| Illegal block in the back | 217 |
| Neutral zone infraction | 160 |
| Offsides | 151 |
| Delay of game | 133 |
| Roughing the passer | 98 |
| Illegal use of hands | 94 |
| Face mask | 88 |
| Illegal formation | 80 |
| Too many men on the field | 57 |
| Unsportsmanlike conduct | 50 |
| Encroachment | 48 |
| Illegal shift | 42 |
| Illegal contact | 40 |
| Taunting | 20 |
| Ineligible receiver downfield | 17 |
| Lowering the head to initiate contact | 17 |
| Horse collar tackle | 16 |
| Illegal motion | 15 |
| Chop block | 14 |
| Tripping | 13 |
| Ineligible man downfield | 11 |
| Illegal blindside block | 6 |
| Illegal low block | 5 |
| Clipping | 4 |
| Illegal Substitution | 3 |
| Illegal touching | 2 |
| Illegal crackback block | 1 |

## Canonical catalogue

For named Player fouls, use the following mapping. Team fouls instead use the explicit variants below. This table specifies vocabulary; legacy import generation remains outside scope.

| Legacy name | Named-Player `eventDetails` |
|---|---|
| Holding | `holding` |
| False start | `falseStart` |
| Pass interference | `passInterference` |
| Unnecessary roughness | `unnecessaryRoughness` |
| Illegal block in the back | `illegalBlockInTheBack` |
| Neutral zone infraction | `neutralZoneInfraction` |
| Offsides | `offsides` |
| Delay of game | `delayOfGame` |
| Roughing the passer | `roughingThePasser` |
| Illegal use of hands | `illegalUseOfHands` |
| Face mask | `faceMask` |
| Illegal formation | `illegalFormation` |
| Too many men on the field | `tooManyMenOnField` |
| Unsportsmanlike conduct | `unsportsmanlikeConduct` |
| Encroachment | `neutralZoneInfraction` |
| Illegal shift | `illegalMotion` |
| Illegal contact | `illegalContact` |
| Taunting | `unsportsmanlikeConduct` |
| Ineligible receiver downfield | `ineligibleReceiverDownfield` |
| Lowering the head to initiate contact | `unnecessaryRoughness` |
| Horse collar tackle | `unnecessaryRoughness` |
| Illegal motion | `illegalMotion` |
| Chop block | `illegalBlock` |
| Tripping | `unnecessaryRoughness` |
| Ineligible man downfield | `ineligibleKickingPlayerDownfield` |
| Illegal blindside block | `illegalBlock` |
| Illegal low block | `illegalBlock` |
| Clipping | `illegalBlock` |
| Illegal Substitution | `illegalSubstitution` |
| Illegal touching | `illegalTouching` |
| Illegal crackback block | `illegalBlock` |

| Unnamed Team foul | `eventDetails` |
|---|---|
| Offensive delay of game | `offensiveDelayOfGame` |
| Defensive delay of game | `defensiveDelayOfGame` |
| Offensive too many men | `offensiveTooManyMenOnField` |
| Defensive too many men | `defensiveTooManyMenOnField` |
| Offensive illegal formation | `offensiveIllegalFormation` |

There are 21 named-Player categories and five unnamed-Team categories. Every named-Player category requires exactly one fouler; the unnamed variants have no Player references.

## Unnamed legacy foul evidence

Checking named penalty rows with an empty `names` list found only Delay of game (133 rows) and Illegal formation (80 rows). The request reports these as offensive Team fouls. This does not establish which additional unnamed Team fouls the target model supports; unnamed defensive too-many-players support was already accepted in the parent interview.

## Comments

- 2026/12/01: Opened at the user's request during the design interview. No penalty types have been approved for inclusion yet.
- 2026/12/01: User rejected the smaller starting catalogue. Review starts with all 31 legacy names; side-specific variants are limited to ambiguous unnamed Team fouls.
- 2026/12/01: User confirmed alignment on the specification and catalogue summary. Ready for coordinated implementation under [spec.md](spec.md).

- 2026/12/02: Implementation completed and reviewed. All four implementation tickets resolved; final `npm run check` passes 127 tests and all static/documentation checks, and the rebuilt seed database plus independent persisted worked examples validate. Changes remain uncommitted under the user's Git policy.
