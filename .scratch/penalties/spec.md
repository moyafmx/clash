# Penalties and turnover Play representation

Status: resolved

Agreed specification. This document consolidates the accepted interview decisions in [requests.md](requests.md) and [penalty-catalogue.md](penalty-catalogue.md). Implemented and verified on `penalties-integration`. All tickets under `issues/` are resolved; model documents and executable representations now agree.

## Scope

Prefer simplicity over comprehensive NFL coverage. Define stored records, meanings, and constraints. Data generation, Play Sheet selection algorithms, and Rulebook adjudication are outside scope.

Support unnamed offensive and defensive Team fouls, flags around possession changes, and the selected legacy foul catalogue. Exclude coach/staff misconduct, enforcement carried to a later conversion or kickoff, a separate live-ball/dead-ball timing field, and kick-touching variants of the illegal-touching category.

## Event additions

| SQL column | TypeScript field | Meaning |
|---|---|---|
| `event_details` | `eventDetails` | Nullable text qualified by Event Name |
| `is_recorded` | `isRecorded` | Required boolean: whether the Event's result counts |

No additional fouling-Team column or flag-outcome link is required.

| Event Name | Event Details | Event Yards | Players |
|---|---|---|---|
| `flag` | Supported foul type | null | Fouler in Main Player when on Event Possession Team; otherwise Related Player. Team fouls have neither Player. |
| `penaltyAccepted` | `scrimmage`, `spotFoul`, or `tackOn` | Actual enforced yards | None |
| `penaltyDeclined` | null | null | None |
| `penaltiesOffset` | null | null | None |

Other Event Names have null Event Details. Enforcement yards are measured in the acceptance Event's Possession Team's direction: negative against that Team, positive in its favor. Actual yards already reflect half-distance and ball-on-the-one adjustments.

Flags retain their actual sequence positions, including around possession changes. Do not append all flags as a suffix or require adjacency between flags or individual outcomes. Outcomes describe impact on the action, not a link to an individual flag. If both decline and acceptance occur, decline precedes acceptance.

The last penalty outcome is Play End for its containing Play; earlier action endings are not Play End. The ordinary first/last Event markers continue to identify stored Play boundaries, including continuation Plays without a snap.

## Cancellation

- Without penalties, or with only declined penalties, all Events are recorded.
- Acceptance need not cancel Events. Mark only cancelled Events FALSE.
- Flags and penalty outcomes are always recorded.
- Cancelled Events remain in historical sequence but do not contribute their result to stats, score, or effective possession. Cancellation alone does not undo elapsed time.
- FALSE Events require acceptance or offsetting in the same Play, or acceptance in the immediately following split Penalty Play.
- Validate historical sequence and effective outcomes separately: a cancelled possession-change Event remains in history but does not create an effective turnover.

## Supported outcome combinations

| Flags | Outcomes, in order |
|---|---|
| 1 | Declined |
| 1 | Accepted |
| 2 | Declined, declined |
| 2 | Declined, accepted |
| 2 | Offset |

At most two flags and one accepted enforcement are supported across an original action and its following Penalty Play together. Splitting rows does not increase the limit. For incomplete legacy offsetting examples with neither foul types nor Players, omit unknown flags and record the known offsetting outcome; do not invent foul information.

## Penalty Plays

Add Play Type `penalty`. Retain the existing Main Player rule without exceptions.

| Situation | Representation | Penalty Play Players | Penalty Play Yard Gain |
|---|---|---|---:|
| Accepted false start before snap | Flag and acceptance only | Fouler, or null for Team foul | Enforced yards |
| Holding cancels a run | One Penalty Play retains cancelled action and recorded penalty Events | Fouler in appropriate Player slot | Enforced yards |
| Penalty cancels interception or lost fumble | One Penalty Play; cancelled turnover creates no effective possession change | Fouler in appropriate Player slot | Enforced yards |
| Turnover stands, return penalty enforced | Turnover Play followed by Penalty Play | Fouler relative to new Possession Team | Enforced yards |
| Run stands, tack-on enforcement follows | Rush Play followed by Penalty Play | Fouler in appropriate Player slot | Tacked-on yards |
| Offsetting fouls cancel action | One Penalty Play | Possession Team fouler as Main; opposing fouler as Related, including Related Player Team; absent for unnamed Team fouls | 0 |
| Foul declined | Original action Play retains its type and participants | No separate Penalty Play | Not applicable |

When a tack-on foul occurs after the run ends, its flag and acceptance are both in the following Penalty Play. If the flag occurs during the preserved run, retain it in the Rush Play and put acceptance in the following Penalty Play. The latter can therefore begin with acceptance alone.

If an interception stands but its return is cancelled, retain the interception and possession change as recorded in the Interception Play. Return and ending Events may be FALSE there, justified by acceptance in the following Penalty Play.

### Cancelled rushing example

| Play field | Value |
|---|---|
| Type | Penalty |
| Possession Team | CIN |
| Main Player | Karras |
| Related Player and Team | null |
| Yard Gain | -10 |

| Event | Event Details | Event Yards | Recorded |
|---|---|---:|---|
| snap | null | null | FALSE |
| handoff | null | null | FALSE |
| run | null | -2 | FALSE |
| tackleInbounds | null | null | FALSE |
| flag | holding | null | TRUE |
| penaltyAccepted | scrimmage | -10 | TRUE |

This table uses the sequence supplied by the request; it does not mandate moving flags after action Events.

## Turnover Play Types

Add `interception` and `fumble` as outcome Play Types. These are not starting actions selected by the Play Sheet. An interception or lost fumble reclassifies the existing original action Play, retaining its opening Events. An own-Team recovery retains the original type.

| Final Type | Main Player | Related Player | Yard Gain |
|---|---|---|---|
| Interception | Passer | Interceptor, with their Team | Net movement in starting Possession Team's direction |
| Fumble | Fumbler | Opponent recoverer, with their Team; null if none | Net movement in starting Possession Team's direction |

Passing Events retain the passer when a receiving fumble makes the receiver the Play's Main Player. Retain preceding rushing, passing, and receiving statistical credit. The later game-statistics alignment supersedes the original recovery-as-rushing convention: own-Team recovery retains its continuing action family, and opponent recovery movement belongs to returns. See the [Metric Reference](../../docs/design/METRIC-REFERENCE.md) for the current calculation rules; no separate recovery-yardage category is used.

A returner losing a subsequent fumble starts a separate Fumble Play at `fumble`. Preceding return movement remains in the first Play. The new Fumble Play starts with the returning Team as Possession Team. Apply this split after interceptions, fumble returns, punts, kickoffs, and missed field-goal returns. Own-Team recovery during a return does not split the Play.

| Sequence | Stored Plays | Yard Gain |
|---|---|---|
| CIN intercepted 15 yards downfield; BAL returns 20 | Interception | -5 |
| BAL then loses a fumble; CIN recovers there and returns 7 | Following Fumble, starting possession BAL | -7 |
| Punt returner loses a fumble | Punt followed by Fumble | Each uses its applicable Yard Gain rule |

Touchback remains an ending Event. End-zone interceptions become Interception Plays; original offensive fumbles recovered by the opponent in the end zone, or fumbled through that end zone without recovery, become Fumble Plays. With no recoverer, Related Player and Related Player Team are null. Retain the awarded-position convention for touchback Play Yard Gain. Existing exclusions of return-fumble touchbacks remain.

Two Point Conversion retains its existing exception: intercepted passes and opponent fumble recoveries terminate as failed conversions, without defensive returns or possession-change Events. Do not reclassify or split them.

## Initial Game States and Drives

Every stored Play keeps its own Initial Game State identity. For a Fumble following an Interception Play, copy the Interception's Initial Game State except for identity, rather than requiring a mid-action snapshot. The copied state's possession, position, and Clock need not describe the continuation Play's actual starting situation. Preserve the separately agreed Play and Event possession meanings. Generation mechanics are outside scope.

| Stored sequence | Drive grouping |
|---|---|
| Original Interception or Fumble Play | Existing starting Team's Drive |
| Continuation Fumble during a return | Null Drive number and Play order |
| Separate penalty enforcement following turnover | Null Drive number and Play order |
| Next offensive series after completed turnover action | New Drive |
| Rush followed by tack-on Penalty without turnover | Both in existing Drive, with consecutive Play orders |

Play order within a Drive counts stored rows, not snaps. Game-level Play numbering still includes continuation and enforcement Plays.

## Coordinated implementation requirements

Update the glossary, conceptual model, logical model, Play Type catalogue, TypeScript, SQL, JSON representations, parsers, and validation together. Bump affected document versions and retain revision history.

Existing assumptions requiring revision include original-action-only classification, mandatory snap/kick openings, terminal action grammar, Play-level participant rules, cancellation-aware score and possession interpretation, Drive grouping, Initial Game State matching for copied continuation states, and fixture builders. Generation and Rulebook algorithms remain deferred.

Verify real record examples at the shared Game-record validation boundary and through storage representations. Include cancelled scores and turnovers, split return penalties, two-flag order, named and unnamed fouls, turnover splits, own recoveries, touchbacks, and unchanged conversion failure behavior. Follow repository database rebuild requirements if schema or seeds change.

## Comments

- 2026/12/01: Consolidated decisions through Q52. Awaiting final shared-understanding confirmation before implementation. No implementation tickets have been created or resolved.
- 2026/12/01: User reviewed the shared-understanding summary and confirmed alignment. Specification accepted and ready for implementation. No implementation has been performed.

- 2026/12/02: Implementation completed and reviewed. All four implementation tickets resolved; final `npm run check` passes 127 tests and all static/documentation checks, and the rebuilt seed database plus independent persisted worked examples validate. Changes remain uncommitted under the user's Git policy.
