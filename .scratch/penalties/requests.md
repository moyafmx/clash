# Record flags and penalties

Status: resolved

> **Note:** Every change in this document must be applied consistently across all implementations of the model: the glossary (`GLOSSARY.md`), the conceptual model (`docs/design/CONCEPTUAL-MODEL.md`), the logical model (`docs/design/LOGICAL-DATA-MODEL.md`, along with `docs/design/PLAY-TYPES.md`), TypeScript, SQL, and JSON. A request is not complete until all of them agree.

This request comes from analyzing penalties in the 272 legacy games (`tmp/old-school/results/week-1..18`). The new model has no penalty concept, so the 3,522 legacy plays with penalties (8% of all plays) are skipped today. This request should become a spec before it is implemented. Follow NFL rules.

## Legacy evidence

| Fact | Count |
| --- | ---: |
| Plays with a penalty | 3,522 |
| Fouls before the snap (the play never ran) | 1,049 |
| Fouls during the play | 2,473 |
| Accepted / declined penalty rows | 2,985 / 549 |
| Plays whose result was cancelled by an accepted foul (stats reversed) | 1,953 |
| Scores removed by a penalty | 53 |
| Plays with two fouls / offsetting fouls | 74 / 31 |
| Fouls by the defense (fouler is not on the team with the ball) | 1,669 |
| Team fouls with no player named (all by the offense in this data) | 213 |

A legacy `penalty` row records: `penaltyName` (31 types), the fouling team `t`, the fouler `names`, `decision` (accept/decline), `yds`, the enforcement flags `spotFoul`, `tackOn`, `halfDistanceToGoal`, `placeOnOne`, plus `automaticFirstDown`, `scrimmageAfter`, `possessionAfter`. The 31 offsetting plays name no foul and no fouler.

Three single-flag examples from week 1, game 001:

1. **Foul before the snap:** False start by Cody Mauch, accepted, 5 yds. The ball moves from the 53 to the 48; 1st and 15.
2. **Accepted foul during the play:** Chase Brown runs for −2; Holding by Ted Karras is accepted, 10 yds from the line of scrimmage. The run and the tackle are cancelled; the ball moves from the 26 to the 16; 1st and 20.
3. **Declined foul during the play:** Baker Mayfield runs 6 yds on 3rd and 7; Holding by Ben Bredeson is declined. The run stands; 4th and 1.

## Request

### New Event columns

| Column (SQL / TypeScript) | Type | Meaning |
| --- | --- | --- |
| `event_details` / `eventDetails` | text, nullable | A qualifier whose allowed values depend on `event_name`: the foul type on `flag`, the enforcement spot on `penaltyAccepted`, null everywhere else |
| `is_recorded` / `isRecorded` | Boolean, required | TRUE when the Event counts. FALSE when an accepted penalty cancels it |

### New Events

| Event | Main Player | Related Player | event_details | event_yards | Meaning |
| --- | --- | --- | --- | --- | --- |
| `flag` | Fouler when on the team with the ball | Fouler when on the opponent | Foul type, e.g. `holding` | null | A foul was called |
| `penaltyAccepted` | none | none | Enforcement spot: `scrimmage`, `spotFoul` or `tackOn` | Actual penalty yards | The penalty is enforced |
| `penaltyDeclined` | none | none | null | null | The penalty is declined; the play stands |
| `penaltiesOffset` | none | none | null | null | Fouls by both teams cancel out |

`event_yards` on `penaltyAccepted` holds the yards actually enforced, measured toward the opposing goal line of the team with the ball: negative for an offensive foul, positive for a defensive foul. Half-distance and ball-on-the-1 enforcement need no extra value, because the actual yards already reflect them (e.g. −7).

### `is_recorded` rules

- Every Event in a Play without penalties is TRUE.
- When a penalty is declined, every Event stays TRUE.
- When an accepted penalty cancels the play's result, the cancelled Events are FALSE. Not every accepted penalty cancels Events: a foul added on after the run (`tackOn`) leaves the run TRUE.
- `flag` and penalty outcome Events are always TRUE.
- FALSE is only allowed in a Play that has a `penaltyAccepted`.
- Scores and stats count only Events with `is_recorded = TRUE`. A cancelled `touchdown` scores nothing.

### Example 2 under this design

| # | event_name | event_details | Main | Related | event_yards | is_recorded |
| --- | --- | --- | --- | --- | ---: | --- |
| 1 | snap | | Burrow | Center | | FALSE |
| 2 | handoff | | Brown | Burrow | | FALSE |
| 3 | run | | Brown | | −2 | FALSE |
| 4 | tackleInbounds | | Brown | Tackler | | FALSE |
| 5 | flag | holding | Karras | | | TRUE |
| 6 | penaltyAccepted | scrimmage | | | −10 | TRUE |

Example 3 has the same shape, ending in `penaltyDeclined` with every Event TRUE. Example 1 is `flag → penaltyAccepted` only.

## Open questions for the spec

1. **Fouls before the snap (1,049 plays).** A Play must start with a snap or kickoff, and it needs a `play_type`. Should there be a new Play Type (e.g. `penalty`), or can `flag` start a Play of the intended type?
2. **Defensive team fouls with no player named.** The fouling team is only implied by which player slot holds the fouler. With no player, a defensive team foul can't be told apart from an offensive one. There are no such cases in the legacy data, but NFL rules allow them (e.g. defensive too many men on the field). Should `flag` record the fouling team?
3. **Two fouls on one play (74).** Does each outcome Event directly follow its own `flag`, or is a link between them needed?
4. **Where the outcome goes.** The penalty outcome becomes the Play's last Event (`is_play_end`), after today's ending Events. Confirm, and say where `flag` goes in the sequence. Legacy data only shows whether the foul came before or after the snap, not the exact moment.
5. **Fouls after the play ends** (20–249 plays, estimated from foul names). Are they represented the same way, or with a separate timing marker?
6. **Play `yard_gain`.** Should it include penalty yards, or only recorded movement? In example 2 that's −10 versus 0.
7. **Automatic first down, loss of down, replay of down.** Should these be implied by the next Game State (adjudicated by the Rulebook), or recorded in `event_details` on `penaltyAccepted`?
8. **Foul type vocabulary.** Fix the allowed `event_details` values per `event_name`: the 31 legacy foul types (camelCase) and the three enforcement spots.
9. **Offsetting fouls (31 plays).** Legacy names no foul or fouler, so their `flag` Events would have no details and no players. Is that acceptable?
10. **Existing rules.** Several rules need updating: the Play End rule, branch sequences, Drive and possession checks, and Play Yard Gain. A cancelled play may have no recorded movement at all.

## Comments

Supported penalty selection is tracked as a separate [penalty catalogue design branch](penalty-catalogue.md).

2026/12/01: User confirmed shared understanding after the design interview. The agreed [specification](spec.md) and [catalogue](penalty-catalogue.md) are ready for implementation; the original proposals below are retained as interview history and are superseded by the specification where they conflict.

### Alignment decisions — 2026/12/01

These decisions supersede conflicting proposals above. The design interview is still open; implementation has not started.

- Prefer simplicity over realism or comprehensive NFL coverage.
- Support defensive Team fouls without a named Player and fouls after possession changes.
- Exclude enforcement on a later Play and a separate live-ball/dead-ball timing distinction.
- `isRecorded = false` retains an Event in the history but excludes its result from stats, score, and resulting possession. Cancellation alone does not undo elapsed time.
- Both `penaltyAccepted` and `penaltiesOffset` can authorize cancelled Events.
- Each `flag` explicitly identifies its fouling Team independently of its optional Player.
- Add the Play Type `penalty` for flag-only Plays before a snap. This preserves classification by the action that occurred rather than the intended action.
- Preserve each `flag`'s position in Event order, including its position relative to possession changes. Do not move flags to a bookkeeping suffix or require adjacency between flags and outcomes. Other Events can occur between flags in an offsetting group.
- Data generation is outside this request. Missing timing in a legacy source does not determine the target model's ordering rules.
- Retain the proposed Event shape: `eventDetails` holds the foul type on `flag` and the enforcement basis (`scrimmage`, `spotFoul`, or `tackOn`) on `penaltyAccepted`. `flag` has null Event Yards; `penaltyAccepted` records actual enforced yards. The four new Event Names remain `flag`, `penaltyAccepted`, `penaltyDeclined`, and `penaltiesOffset`.
- Plays without penalties and Plays with only declined penalties retain all Events as recorded. Accepted penalties can cancel Events, but acceptance does not necessarily imply cancellation.
- Down effects belong to the resulting Game State. Rulebook determination of those effects is outside this request; no additional Event fields for down effects are requested.
- Limit each Play to at most two flags and at most one `penaltiesOffset` Event. Flags can have other Events between them.
- Individual outcomes need no link or ordered matching to flags: outcomes describe the impact on the Play. When both `penaltyDeclined` and `penaltyAccepted` occur, declined precedes accepted.
- In example 2, the Play has `playType = penalty`, Main Player is the fouler (null for a Team foul), and `yardGain = -10`, the actual enforced penalty yards. The cancelled run remains in the Event history. Penalty Plays therefore include cancelled-action Plays as well as flag-only Plays before the snap.
- Tack-on enforcement that preserves a run is a separate following Penalty Play. The Rush Play records the run normally; the Penalty Play records the tacked-on yards. This differs from carrying enforcement to a later conversion or kickoff, which remains excluded. Event ownership across the two Plays is still to be settled.
- A declined foul preserves the original Play Type, Main Player, and Yard Gain. For a six-yard run with a declined foul, these are `rush`, the runner, and `6`; all Events remain recorded.
- Preserve the Main Player rule without exceptions. On a Penalty Play, a fouler on the Possession Team can be Main Player; an opposing-Team fouler is Related Player with null Main Player. A Team foul has no Player.
- Confirmed tack-on example: Brown runs six yards and is tackled, then a defender commits unnecessary roughness. The Rush Play contains the normal action Events and has Yard Gain 6. The following Penalty Play contains `flag` (unnecessary roughness, defender as Related Player) then `penaltyAccepted` (`tackOn`, Event Yards 15), and has Yard Gain 15. All Events in both Plays are recorded.
- If a defender fouls during a run that stands, retain the `flag` among the Rush Play's action Events at its actual sequence position. Put `penaltyAccepted` in the following Penalty Play, which records the enforced yards and the fouler. A penalty outcome can therefore occur in a different Play from its flag.
- A cancelled run with offsetting fouls is one Penalty Play containing the cancelled action Events, both recorded flags, and a recorded `penaltiesOffset`. Its Yard Gain is 0. Record the Possession Team's fouler as Main Player and the opposing Team's fouler as Related Player, including Related Player Team. A Player can be absent for a Team foul. This supersedes the proposal to leave both Play-level Player references null.
- Present penalty examples as tables during the design interview.
- Allowed outcome combinations: one flag has one declined or accepted outcome; two flags have two declined outcomes, a declined outcome followed by an accepted outcome, or one offsetting outcome. At most one accepted enforcement is allowed per Play. Applying these rules across a split tack-on sequence remains to be specified.
- Expanded design scope: introduce outcome Play Types `interception` and `fumble`. The Play Sheet selects the starting action; an interception or lost fumble reclassifies the existing Play, retaining its full Event sequence in one Play row. An own-Team recovery retains the original Play Type. Participant assignments and Yard Gain for the new outcome types remain open. This supersedes the current model's original-action classification for these turnovers.
- Statistical simplification: record all movement after a fumble recovery as rushing yards for the recovering Player, including opponent recovery returns. Do not use a separate recovery-yardage category. Preserve the preceding rushing or passing/receiving credit, the fumble, the recovery, and any possession change. Example: Brown runs 8 yards and a teammate recovers and advances 4: Brown has 8 rushing yards, teammate has 4 rushing yards. If an opponent instead returns 20, Brown has 8 rushing yards and the opponent has 20 rushing yards. This deliberately differs from NFL statistical recovery-yardage categories.
- Turnover Play participants: `interception` records the passer as Main Player and interceptor as Related Player; `fumble` records the fumbling Player as Main Player and opponent recoverer as Related Player. Related Player Team identifies the gaining Team. On a receiving fumble, the passer remains identified on the passing Events.
- Turnover Play Yard Gain is net field movement measured in the starting Possession Team's direction. An interception 15 yards downfield returned 20 has Yard Gain -5. A run or completion for 8 followed by an opponent fumble return of 20 has Yard Gain -12. Individual statistical yardage remains derived from Events.
- A second turnover during a return creates a second Play rather than being folded into the first turnover Play. An interception followed by the interceptor losing a fumble is an Interception Play followed by a Fumble Play; two successive lost fumbles are two Fumble Plays. Event boundaries, starting possession, and per-Play yard allocation for these splits remain open.
- A Punt followed by a lost fumble on its return is recorded as a Punt Play followed by a Fumble Play. This supersedes the proposal to retain the whole sequence under `punt`.
- Confirmed split boundary: when a returner loses a fumble, the following Fumble Play begins with `fumble`; preceding return movement remains in the first Play. The following Play's starting Possession Team is the returning Team, and its initial ball position is the fumble spot. Example: CIN pass intercepted by BAL produces `snap → dropback → interception → possessionChange → interceptionReturn` in the Interception Play, then `fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds` in a BAL-starting Fumble Play.
- Existing Two Point Conversion agreement remains: interception ends with `interception → twoPointConversionFailed`; opponent fumble recovery ends with `fumble → fumbleLost → tackleInbounds → twoPointConversionFailed`. No defensive return or possession-change Event is recorded, and the Play retains `twoPointConversion`.
- Confirmed per-Play yard allocation: CIN interception 15 yards downfield returned 20 by BAL, followed by BAL losing a fumble returned 7 by CIN, yields an Interception Play with starting possession CIN and Yard Gain -5, then a Fumble Play with starting possession BAL and Yard Gain -7. BAL has 20 interception-return yards; CIN recoverer has 7 rushing yards. Both Plays use the confirmed losing/gaining Player assignments.
- Apply the same return-fumble split to kickoff and missed-field-goal returns: retain return movement in the Kickoff or Field Goal Play, then start a Fumble Play at the lost fumble.
- Touchback classification: an interception in the end zone is an Interception Play ending with `touchback`, not a Pass Play. An offensive fumble recovered by the opponent in the opponent's end zone is a Fumble Play ending with `touchback`. Touchback remains an ending Event, not a Play Type. Classification of an unrecovered fumble through the opponent's end zone remains open.
- An unrecovered offensive fumble through the opponent's end zone is also a Fumble Play, with the fumbler as Main Player, null Related Player and Related Player Team, and `possessionChange → touchback` as its ending.
- An own-Team recovery during a return does not split the Play: interception followed by a fumble recovered by the intercepting Team remains one Interception Play; punt return followed by receiving-Team recovery remains one Punt Play. A lost fumble creates the additional Fumble Play.
- An accepted penalty cancelling an interception produces one Penalty Play, not an effective Interception Play followed by enforcement. Cancelled action and possession-change Events remain in history with `isRecorded = false`; flags and acceptance remain recorded. Example: accepted defensive holding gives Penalty Play Main Player null, defensive fouler as Related Player, and Yard Gain +5.
- Every split Play retains its own Initial Game State identity. For an Interception followed by a Fumble Play, the Fumble's Initial Game State is a copy of the Interception's state except for its separate identity, rather than a snapshot at the fumble spot. This deliberately permits the copied state's possession, field position, and Clock to differ from the continuation Play's starting situation; compatibility with existing Play/state validation must be specified. This supersedes the proposed intermediate snapshot in Q34. State generation remains outside scope. The Fumble Play's previously agreed starting Possession Team and Event boundary remain unchanged.
- Fouling-Team attribution is refined: use the named Player for Player fouls; use offensive/defensive `eventDetails` variants only for unnamed Team fouls that would otherwise be ambiguous. Review the catalogue from all 31 legacy names. A separate fouling-Team column is not the chosen approach; this supersedes the earlier proposal that each flag explicitly stores a Team reference.
- Catalogue decisions: unnamed illegal formation is explicitly `offensiveIllegalFormation`. Other supported unnamed Team fouls are offensive/defensive delay of game and offensive/defensive too many men on field. Player fouls keep unsplit names. Unsportsmanlike conduct requires a named Player; coach and staff misconduct is excluded. See the catalogue branch for exact values.
- For incomplete legacy offsetting cases with no foul types or foulers, omit unknown flag Events and record the known `penaltiesOffset` outcome after the cancelled action Events. The Play is Penalty, Yard Gain 0, and Play-level Players are null. Known flags retain their actual Event positions. This is an explicit exception to requiring two flags for an offsetting outcome.
- Governing action/penalty split rule: split the action and penalty when there is an effective change of possession. A penalty cancelling an interception or lost fumble cancels that possession change, so the action and penalty remain one Penalty Play. If the turnover stands and enforcement cancels return Events only, retain the turnover Play and following Penalty Play. Separately confirmed tack-on splits also remain in effect.
- Cancellation across split Plays is allowed: recorded interception and possession change can be followed by cancelled return/ending Events in the Interception Play, with `penaltyAccepted` in the immediately following Penalty Play. The following acceptance justifies those FALSE Events. Acceptance or offsetting in the same Play can also justify cancellation.
- The final penalty outcome is Play End for its containing Play. Earlier tackle, scoring, and other Events in that Play have `isPlayEnd = false`. Applies to accepted, declined, offsetting, and separate enforcement Plays.
- Drive grouping: a continuation Fumble Play during a return and a separate post-turnover Penalty Play have null `driveNumber` and null `playOrder`. Keep the original turnover Play in the starting Team's existing Drive. A new Drive begins with the next offensive series, not each intra-action possession change. Example: CIN Drive 4 Interception, BAL-starting continuation Fumble with no Drive, then CIN's next offensive series in Drive 5. If BAL retains the interception through enforcement, its Penalty Play has no Drive and BAL's next offensive series starts Drive 5. This does not change normal Game-level Play identity or sequence.
- A separate tack-on Penalty Play without a possession change remains in the existing Drive and takes the next `playOrder`. Example: CIN Drive 4 Rush order 3, Penalty order 4, next offensive Play order 5. Drive Play order counts stored Play rows, not snaps.
- Apply the two-flag and one-accepted-enforcement limits across an original action and its following Penalty Play together. Splitting those records does not increase supported foul counts. Individual outcomes remain unlinked to flags.

- 2026/12/02: Implementation completed and reviewed. All four implementation tickets resolved; final `npm run check` passes 127 tests and all static/documentation checks, and the rebuilt seed database plus independent persisted worked examples validate. Changes remain uncommitted under the user's Git policy.
