# Fixes from the legacy week-1 translation

Status: resolved

> **Note:** Every change in this document must be applied consistently across all implementations of the model: the glossary (`GLOSSARY.md`), the conceptual model (`docs/design/CONCEPTUAL-MODEL.md`), the logical model (`docs/design/LOGICAL-DATA-MODEL.md`, along with `docs/design/PLAY-TYPES.md`), TypeScript, SQL, and JSON. A request is not complete until all of them agree.

These change requests come from translating the 16 week-1 legacy games into the new Play/Event/Game State model. The findings are in `tmp/new-school/week-1/REPORT.md`. Each request below should become its own spec under `.scratch/<feature-slug>/spec.md` before it is implemented. Requests are listed in implementation order; a later request may depend on an earlier one.

## Request 1: Rename Event `yardGain` to `eventYards`

Status: resolved

### Problem

Play and Event both use the property `yardGain` (`yard_gain` in SQL and JSON). `docs/design/LOGICAL-DATA-MODEL.md` says properties that express the same concept share a name, and it names `yardGain` as its example. The two properties do not express the same concept:

| | Event | Play |
| --- | --- | --- |
| Measures | The distance of one action within the Play | The Play's overall result |
| Direction | The Event's Possession Team, which can change mid-Play | The Possession Team at the start of the Play |
| Rush and Pass | One value per movement (run, catch, return) | Net field movement |
| Field Goal | Kick travel | Kick distance when good; null when missed or blocked |
| Kickoff, Punt, conversions, Onside Kick | Kick and return distances | Always null |
| Ending and scoring Events | Null | |

The Play value is not the sum of its Events. In the design's own example, an 8-yard run followed by a 20-yard fumble return by the defense records `run` +8 and `fumbleReturn` +20, but the Play records −12.

### Request

Rename the Event property from `yardGain` to `eventYards` (`event_yards` in SQL and JSON). The Play property stays `yardGain` / `yard_gain`. This is a rename only: every value the Event rules currently produce stays the same.

### Proposed glossary definitions

Replace the current **Yard Gain** entry, which describes both entities, with two entries:

**Yard Gain**:
The signed net result of a Play, with negative values for a loss and zero for no gain. Rush and Pass record net field movement in the direction of the Team that possessed the ball when the Play started, using the awarded position on a touchback. A good Field Goal records the kick distance. Other Play Types, and missed or blocked Field Goals, record null. Yard Gain is not the sum of the Play's Event Yards.

**Event Yards**:
The signed distance of a single Event's action, measured toward the opposing goal line of the Event's Possession Team; negative values move away from it. Movement Events (run, catch, return, kick travel) record the distance covered before the next distinct action. Ending and scoring Events record null, because the preceding movement Event already holds the distance. For example, an 8-yard run followed by a 20-yard fumble return by the defense records +8 on the run and +20 on the return, while the Play's Yard Gain is −12.

### Scope for the spec

- TypeScript types and row mapping (`src/rows.ts`), validation (`src/play-types.ts`, `src/game-records.ts`, `src/model.ts`), and storage/DB validation (`src/db-validation.ts`, SQL DDL).
- `docs/design/CONCEPTUAL-MODEL.md`: the Event row in the entity table (line 19), the `yardGain` example in the shared-name rule (line 24), and the "Possession, Players, and Yard Gain" section (line 59). Add a version-history row.
- `docs/design/LOGICAL-DATA-MODEL.md`: the Event definition, DDL, JSON examples, and the `yardGain` example in the shared-name rule. Add a version-history row.
- `docs/design/PLAY-TYPES.md`: the "Yard Gain" column and wording wherever it refers to Events. Play Yard Gain wording stays. Add a version-history row.
- `GLOSSARY.md`: the two entries above.
- Tests and fixtures (`test/`, `test/support/game-fixtures.ts`), and the regenerated JSON/CSV examples in `tmp/play-type-examples`.
- Historical documents and version-history rows already written stay unchanged.

### Acceptance

- No Event row, type, or document uses `yard_gain` / `yardGain`. Every Play row still does.
- All exported examples regenerate with identical values under the new Event column name.
- `npm run check` passes.

## Request 2: Record intended pass depth on incomplete passes

Status: resolved

Blocked by: Request 1

### Problem

The legacy model records how far downfield an incomplete pass was thrown (`passIncomplete.yds`). The new model fixes `passIncomplete` Yard Gain at zero, so the value is lost. In week 1 this affected 408 translated plays.

Legacy example (game 001): Joe Burrow throws incomplete to Mike Gesicki with `"yds": 22`. The new Event keeps the QB, the intended receiver, and the possession Team, but not the 22.

Legacy values in week 1, including penalty plays and two-point tries: 438 incomplete passes, whole numbers from −3 to 75, median 10. Seven are negative (throws behind the line of scrimmage) and seven are zero.

### Request

After Request 1, record the intended pass depth in `eventYards` on `passIncomplete` Events: the signed distance from the line of scrimmage to the point where the ball was thrown, measured toward the Possession Team's opposing goal line. Negative values are throws behind the line.

The field is optional: null when the depth is unknown. Zero means a throw to the line of scrimmage. This replaces the current rule that fixes it at zero.

Play Yard Gain is unchanged: an incomplete pass still records 0 on the Play, because the ball did not move. This is the case where Event Yards and Play Yard Gain differ on purpose, and the reason Request 1 separates them.

### Proposed glossary change

Add to the **Event Yards** definition from Request 1:

> On an incomplete pass, Event Yards records the intended depth of the throw from the line of scrimmage, not field movement.

### Scope for the spec

- `passIncomplete` in Pass and Two Point Conversion branches (PLAY-TYPES participant tables and Yard Gain rules), with validation accepting any signed whole number or null.
- No other Event's Event Yards rule changes.
- Per the note at the top: the glossary, conceptual model, logical model, PLAY-TYPES, TypeScript validation, SQL, and JSON examples all describe the new `passIncomplete` rule.
- Example data and fixtures that show a non-zero intended depth, a negative one, and null.
- The legacy translator maps `passIncomplete.yds` to `eventYards`, which removes the "incomplete pass depth" fidelity loss from the week-1 report.

### Open questions for the spec

- Should completed passes also record air yards separately from yards after the catch? The legacy model does not split them, so this is out of scope unless requested.
- Should validation cap the value (for example, no deeper than the distance to the end line)?

## Request 3: Add a `tackleAssist` Event

Status: resolved

### Problem

A tackle Event holds one tackler, in its Related Player. When two defenders share a tackle, the second tackler is lost, and so is the fact that the tackle was shared. In week 1 this happened on 305 translated plays. The legacy format records each tackler as its own `defTckAst` stat row.

### Request

Add an Event named `tackleAssist` to record the second tackler on a shared tackle.

- **Position:** it can only appear immediately before a `tackleInbounds` or `tackleOutbounds` Event. It never ends the Play (`is_play_end` false) and never starts it.
- **Format:** the same as the tackle Event that follows it:
  - Main Player: the ball carrier, the same Player as the following tackle's Main Player.
  - Related Player: the assisting tackler, an opponent.
  - Possession Team: the same as the following tackle.
  - Event Yards: null.
- **Distinct tacklers:** its Related Player must differ from the Related Player of the following tackle Event.
- **Optional:** every branch that contains `tackleInbounds` or `tackleOutbounds` also allows the same branch with `tackleAssist` inserted before that tackle.

### Glossary

**Tackle Assist**:
An Event recording a second defender who shared a tackle. It immediately precedes the `tackleInbounds` or `tackleOutbounds` Event that names the other tackler, and it never ends a Play.

### Scope for the spec

- Event name catalogue, the PLAY-TYPES sequence and participant tables for every Play Type with tackle endings, and validation of the position and distinct-tackler rules.
- The branch catalogue and exported examples: decide whether to list the `tackleAssist` variant of each tackle branch or describe it once as an optional insertion.
- The legacy translator records the second `defTckAst` player as `tackleAssist`, which removes the "assisted tackler" fidelity loss.

### Open questions for the spec

- Playerless `tackleInbounds` after an own-team recovery has no tackler. Is `tackleAssist` allowed before it? Proposed: no.
- Are more than two tacklers allowed (one week-1 play had four assisted tacklers)? Proposed: no, at most one `tackleAssist` per tackle.
- When the legacy data has two solo tacklers on one play (10 plays, e.g. a tackle after a fumble return), the tacklers end separate actions, so those plays are not shared tackles. Proposed: no `tackleAssist`.

## Request 4: Allow kneel yardage of −1 or −2

Status: resolved

### Problem

The new model fixes kneel yardage at zero. The legacy model records each kneel as a loss of 1 or 2 yards, also counted as a rush with negative rushing yards. Week 1 had 24 kneels: 14 at −1 and 10 at −2.

Legacy example (game 001): `{"type":"kneel","names":["Baker Mayfield"],"t":1,"yds":-2}`.

### Request

In the Rush branch `snap → kneel`, the `kneel` Event's yards and the Play's Yard Gain must be −1 or −2 instead of zero. The Play's Yard Gain equals the `kneel` Event's value, and the next Game State's Yards To Goal reflects the loss.

### Scope for the spec

- PLAY-TYPES (the kneel rows and the Rush Yard Gain rules), the conceptual and logical models ("kneels record zero for simplicity"), validation, and examples.
- If Request 1 is already implemented, the Event field is `eventYards`.
- The legacy translator copies `kneel.yds`, which removes the "kneel yards" fidelity loss.

### Open question for the spec

- Is zero still allowed, for example for a kneel at the opponent's 1-yard line? Proposed: no; only −1 and −2.

## Request 5: Record dropback fumble spot and own-recovery advance

Status: resolved

Blocked by: Request 1

### Problem

The new model places every direct dropback fumble at the line of scrimmage, and allows no advance after the fumbling Team recovers. Both distances are lost, and the Play's Yard Gain can disagree with the next Game State.

Legacy example (game 001, play 69): Burrow fumbles 8 yards behind the line (`ydsBefore: -8`), Perine recovers for CIN and advances 9 (`yds: 9`). The new Events record neither number; the Play records 0, while the next Game State correctly shows a 1-yard net gain. Week 1 had 16 dropback fumbles, between 2 and 8 yards behind the line (median 5), and 16 own-team recoveries with an advance.

### Request

**Part A: dropback fumble spot.** On a direct dropback fumble (`snap → dropback → fumble`), the `fumble` Event's Event Yards records the distance from the line of scrimmage to where the QB fumbled: a whole number from −2 to −10. This applies to Pass and Two Point Conversion. Sack-fumbles keep their current rule (the sack records the loss).

**Part B: advance after own-team recovery.** After `fumbleRecovered`, the recovering Player can advance the ball. The advance is recorded in the `fumbleRecovered` Event's Event Yards (zero when there is no advance).

After `fumbleLost`, an advance is already allowed: the opponent's `fumbleReturn` Event records it. No change is needed there.

**Play Yard Gain** for Rush and Pass remains net field movement and must agree with the next Game State: in the example, −8 + 9 = +1.

### Scope for the spec

- PLAY-TYPES: the Pass and Two Point Conversion dropback-fumble rule ("Direct dropback fumbles occur at the line of scrimmage for simplicity"), the own-recovery rules in Rush, Pass and Two Point Conversion, and the participant tables.
- Validation of the −2 to −10 range and the net Play Yard Gain.
- The legacy translator maps `ydsBefore` and the recovery `yds`, removing the "fumble spot" and "own-recovery advance" losses.

### Open questions for the spec

- Range: the request was written as ".2 and −10"; this spec assumes −2 to −10. Confirm.
- Ending after an advance: today the tackle after an own-team recovery is playerless. With an advance, should it name the recovering Player and the tackler like an ordinary tackle, and allow `playerOutbounds` or `touchdown`?
- Should Part B also apply to the second fumble's own-team recovery?

## Alignment status

The interview below supersedes the original request text where they conflict. Its scope is adjustments to the new model; translator changes and fidelity reporting are excluded. All individual interview decisions and the complete agreement are confirmed by the user in Q24.

Draft specs, in implementation order:

1. [Separate Event Yards](../event-yards/spec.md)
2. [Incomplete-pass depth](../incomplete-pass-depth/spec.md)
3. [Tackle Assist](../tackle-assist/spec.md)
4. [Kneel losses](../kneel-yardage/spec.md)
5. [Fumble loss and recovery advance](../fumble-recovery-advance/spec.md)

## Comments


### Alignment round 1 — 2026/12/01

The user confirmed the following decisions. Alignment remains in progress; implementation is not authorized by this interview.

- Create a separate spec for each of the five requests. Each spec covers all affected representations of the new model and examples. The scope correction below excludes translator changes.
- Rename Event yardGain to eventYards, including storage names, without changing values in Request 1. Play yardGain keeps its name. Keep glossary definitions concise and detailed rules in the design docs.
- Allow at most one tackleAssist per tackle. This is an intentional simplification. Do not report omitted additional tacklers as a fidelity loss.
- Kneel distances are exactly −1 or −2, never zero. Event Yards, Play Yard Gain, and resulting field position agree.
- Direct dropback fumble distance is −10 through −2 inclusive in Pass and Two Point Conversion. Sack-fumbles retain their current distance rule.
- Own-team recovery advances apply to every fumbleRecovered occurrence in Rush, Pass, and Two Point Conversion, including recovery of a second fumble. Additional Play Types and permitted endings remain open.


### Scope correction and alignment round 2 — 2026/12/01

The goal is to improve the new model's representation of Plays. Legacy data supplies sample Plays for testing; its format does not define requirements. Translator behavior and fidelity reporting are outside this exercise. This overrides translator requirements in the original requests and the initial interview framing. Q9, which asked about translator tackler selection, is withdrawn.

Confirmed decisions:

- Q7: Incomplete-pass Event Yards accepts any signed whole number or null, without a field-position cap. Depth is measured from the line of scrimmage, including throws into the end zone. Null means unknown and zero means the line. Play Yard Gain stays zero. Separate air yards for completed passes are out of scope.
- Q8: An optional tackleAssist may immediately precede any named tackleInbounds or tackleOutbounds, including sacks, returns, and conversions. It cannot precede a playerless tackle. It repeats the carrier and Possession Team, names a distinct opposing tackler, and has null Event Yards. Describe the optional insertion once rather than duplicating every branch.
- Q10: Reject a kneel whose loss reaches or crosses the offense's own goal line. Kneel safeties remain excluded.
- Q11: Own-team recovery means recovery by the Team that committed the immediately preceding fumble, including a defending Team during a return.
- Q12: Apply the same fumbleRecovered Event Yards meaning to Punt and Field Goal recovery branches. Do not change their Play Yard Gain rules.
- Q13: fumbleRecovered Event Yards is a required nonnegative whole number, measured from the recovery spot. Zero means no advance. Separate loose-ball travel remains omitted.
- Q14: An advancing own-team recoverer may fumble again within the maximum of two fumbles per Play. A second own-team recovery may advance but cannot lead to a third fumble.

Recovery endings, conversion outcomes, and field-position validation remain open.


### Alignment round 3 — 2026/12/01

- Q15 accepted: Positive own-recovery advance allows tackleInbounds, tackleOutbounds, playerOutbounds, or touchdown. The ending names the recovering Player as carrier. Tackles name an opposing tackler and may have tackleAssist. Conversion outcomes remain subject to Q18.
- Q16 accepted: Zero-yard own recovery allows the existing playerless tackleInbounds marker or an ordinary named ending. Playerless tackles cannot have assists.
- Q17 accepted: Safeties after own-team recovery remain excluded. Reject sequences requiring that outcome.
- Q18 deferred at the user's request: Follow up on conversion recovery success and failure later. No proposed conversion outcome is accepted yet.
- Q19 rejected: Do not add a cross-record invariant equating Rush or Pass movement with resulting Game State field position. The Rulebook determines Game State. Penalties may cause awarded field position to differ from recorded Play movement. This overrides the original Request 5 requirement that Play Yard Gain must agree with the next Game State and qualifies round 1's kneel field-position wording: its loss is input to Rulebook adjudication, not a direct cross-record equality check.


### Alignment round 4 — 2026/12/01

- Q20 accepted: Rush and Pass Play Yard Gain remains net recorded movement in the starting Possession Team's direction, including direct dropback fumble loss and own-recovery advance. This is internal Play calculation, not equality with the next Game State.
- Q21 accepted: fumbleRecovered retains no Main Player and the recovering Player as Related Player. Its Event Yards records that Player's advance; subsequent movement and ending Events use that Player as carrier.
- Q22 accepted: fumbleLost rules remain unchanged, including restrictions after a second fumble and on special-teams branches.
- Q23 accepted: Own-recovery advance cannot exceed the distance from the recovery spot to the opposing goal line. Reaching the line requires a scoring outcome; stopped endings remain short of it. Conversion handling remains open under Q18.

The original Q18 recommendation incorrectly proposed touchdown before twoPointConversionGood. The existing conversion convention uses twoPointConversionGood instead of touchdown. The follow-up recommendation preserves that convention; it is not yet accepted.


### Alignment round 5 — 2026/12/01

Q18 accepted with the corrected recommendation: Offensive own-team recovery on Two Point Conversion can advance and succeed using twoPointConversionGood instead of touchdown. Stopped endings append twoPointConversionFailed. Zero advance may retain the playerless tackle before failure. Another fumble is allowed within the two-fumble limit. Opponent recovery still fails without a return. Play Yard Gain remains null.

All individual decisions are settled. Five specs capture them. The user confirmed the complete agreement in Q24; implementation has not begun.


### Final confirmation — 2026/12/01

Q24 accepted: The user confirmed that all five specs represent the shared understanding. Alignment is complete. Implementation has not begun; request and spec statuses remain needs-triage because the model changes are not implemented.


### Implementation complete — 2026/12/01

All five linked specs are implemented and resolved under the confirmed alignment, which supersedes the original translator requirements. npm run check passes with 93 tests. The storage test validates and exports 181 synthetic examples in real in-memory DuckDB. Thirteen logical-model JSON blocks validate. The persistent database was rebuilt with 32 Teams, 1,664 Players, and 272 Games; a direct query confirms event_yards on fact_events, yard_gain on fact_plays, and no generated Play, Event, or Game State rows in that seed database. Standards review findings were corrected; Spec review found no remaining defects.

Commit isolation check: npm run check also passes with 86 tests on the proposed commit snapshot, without the unrelated preexisting working-tree changes. The shared workspace passes 93 tests.
