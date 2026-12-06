# Rulebook adjudication for all supported Play Types

Status: resolved

## Problem Statement

Clash validates and stores eleven Play Types, but the Rulebook adjudicates only opening Kickoff touchbacks. The simulation needs one service that turns any supported completed action into its Play records, resulting Game State, and allowed next Play Types. The coverage boundary is the [Clash Play Type catalogue](../../docs/design/PLAY-TYPES.md), including its shared rules, prose branches, optional Event insertions, and penalty variants.

## Solution

This implementation covers regulation. Overtime adjudication is deferred.

Extend the existing [Rulebook](../../docs/design/RULEBOOK.md) to all currently supported Event branches. Use the [local 2026 NFLRB PDF](../../docs/nfl/ops-2026-NFL-Rulebook-FINAL.pdf) for awards, timing, and enforcement. Preserve documented Clash conventions where the simulation simplifies NFL outcomes. The same NFLRB is available from [NFL Football Operations](https://operations.nfl.com/rules-officiating/2026-nfl-rulebook).

## User Stories

1. As a simulation caller, I want one Rulebook entry point for all supported starting Play Types, so that the simulation uses a consistent contract.
2. As a Play Sheet caller, I want the allowed next Play Types, so that I can choose a legal action.
3. As a simulation caller, I want only Kickoff as the opening choice and no options after Game completion, so that I can start and stop the Game correctly.
4. As a recording caller, I want consecutive Play IDs and an Event-to-Play mapping, so that I can record an action that spans multiple Plays.
5. As a recording caller, I want Game State values independent of Play ID and sequence, so that I can assign those values when recording.
6. As a simulation caller, I want explicit missing-input errors, so that the Rulebook never guesses a spot or possession.
7. As a simulation caller, I want elapsed Game Clock time applied once across the completed action, so that a split action does not double-count time.
8. As a simulation caller, I want the end-of-action Clock value and status, so that separate timing logic can prepare the next Initial Game State.
9. As a simulation caller, I want Kickoff touchbacks at the 20 or 35 under the applicable rule, so that first touch and the kick origin affect the award.
10. As a simulation caller, I want a Kickoff fair catch placed at the applicable spot, so that the receiver starts a new series there.
11. As a simulation caller, I want Kickoff returns to handle ordinary endings and supported recoveries, so that the resulting state reflects the full return.
12. As a simulation caller, I want handoffs, keepers, and scrambles to apply recorded movement, so that each produces the correct Down and spot.
13. As a simulation caller, I want a kneel's recorded loss and elapsed time reflected in the state, so that the next Down and Clock are correct.
14. As a simulation caller, I want inbounds, out-of-bounds, touchdown, and supported safety endings resolved, so that the following action fits the result.
15. As a simulation caller, I want own-Team recoveries to retain the original Play Type and use signed recovery movement, so that a retained ball stays with the right Team.
16. As a simulation caller, I want a completion to count its recorded gain once, so that the Rulebook does not count yards after the catch twice.
17. As a simulation caller, I want incomplete-pass depth excluded from movement, so that the next spot is unchanged before enforcement.
18. As a simulation caller, I want sack and direct-dropback fumble losses applied once, so that recoveries start from the correct spot.
19. As a simulation caller, I want an effective interception to reclassify the original Pass, so that the passer, interceptor, possession change, and return appear in the right record.
20. As a simulation caller, I want an interception touchback at the receiving Team's own 20, so that the zero-yard return does not leave the ball on the goal line.
21. As a simulation caller, I want recovered and unrecovered offensive-fumble touchbacks adjudicated, so that both award possession without inventing a recoverer.
22. As a simulation caller, I want a lost fumble during a return to create a continuation Play, so that a second possession change can be represented within the action.
23. As a recording caller, I want tackle assists retained without changing the result, so that Player attribution does not affect adjudication.
24. As a simulation caller, I want a Punt fair catch, downed punt, or out-of-bounds punt placed at its recorded endpoint, so that the receiver gets the correct spot.
25. As a simulation caller, I want a Punt touchback placed at the 20, so that the receiving Team starts at the correct award.
26. As a simulation caller, I want Punt returns and supported fumbles resolved, so that the state reflects where the action finishes.
27. As a simulation caller, I want blocked Punt and Field Goal awards to use the approved Clash conventions, so that existing blocked-kick branches behave consistently.
28. As a recording caller, I want a good Field Goal to record actual kick distance and award three points, so that its summary and score are correct.
29. As a simulation caller, I want an unreturned Field Goal miss to use the actual kick spot or the receiving Team's 20, so that an assumed holder depth cannot change the award.
30. As a simulation caller, I want a returned Field Goal miss to include any supported return and recovery, so that the actual ending determines the award.
31. As a simulation caller, I want good, missed, and blocked Extra Points to award one or zero, so that each branch yields the correct score.
32. As a simulation caller, I want successful Two Point Conversions by handoff, keeper, scramble, or completion to award two, so that each supported success counts.
33. As a simulation caller, I want conversion failures by tackle, out of bounds, sack, incompletion, or interception to award zero, so that they do not create a normal scrimmage possession.
34. As a simulation caller, I want the Try to remain in the touchdown's Period with zero duration, so that a required Try can follow an expiring touchdown.
35. As a simulation caller, I want touchdowns and safeties credited to the actual scoring Team, so that returns and safeties lead to the correct next action.
36. As a simulation caller, I want Onside Kick recovery and return branches resolved, so that the correct Team receives the award.
37. As a simulation caller, I want first downs, goal-to-go, and turnover on downs determined from the effective spot and line to gain, so that no synthetic turnover Event is needed.
38. As a simulation caller, I want declined fouls to preserve the action, so that they do not change its classification or award.
39. As a simulation caller, I want before-snap acceptances and accepted fouls that cancel the action to produce a Penalty Play, so that enforcement governs the outcome.
40. As a simulation caller, I want penalty awards, automatic first down, loss of Down, and replay of Down applied where called for, so that yardage alone does not decide the series.
41. As a recording caller, I want separate tack-on and post-turnover enforcement Plays in the documented cases, so that the action and enforcement retain their boundaries.
42. As a simulation caller, I want offsetting fouls to replay the applicable Down and remove cancelled outcomes, so that the series reflects the effective result.
43. As a recording caller, I want flags and cancelled Events retained in order, so that historical action and effective outcomes remain distinguishable.
44. As a simulation caller, I want regulation Period boundaries and halftime resolved, so that the Game continues in the correct situation.
45. As a simulation caller, I want to distinguish a Game decided in regulation from a tie at regulation expiry, so that a regulation tie is handled explicitly.
46. As a maintainer, I want every supported branch mapped to a successful service test with independently expected results, so that gaps are visible.

## Implementation Decisions

### Service and record boundaries

- Keep the public Rulebook service and dispatch on the intended starting Play Type. The Events determine the recorded Play Type or Types. Interception, Fumble, and Penalty are outcomes and never choices for the Play Sheet. Use the [shared Event interpretation](../rulebook-event-interpretation/spec.md) in adjudication and record validation. The Rulebook applies field awards, points, Down, and Clock rules to the interpreted facts.
- Receive pre-Play Game State values, ordered Events, elapsed Clock seconds, intended starting Play Type, and last used Play ID. Require zero explicitly for the opener. Allocate consecutive Play IDs without using the reserved final-state marker. Return all Play rows, each input Event assigned exactly once, one resulting state after the whole action, and the next allowed set. Before the action loop, the Rulebook simulates one pregame toss, returns the opening Kickoff Game State, and retains the opening receiver. On reload it restores the assignment from the recorded opening Kickoff. Preserve Event facts and order, assigning row-local order and boundary markers. Add no football Events.
- Follow the [Drive boundaries](../../docs/adr/0003-transition-plays-outside-drives.md) and [penalty and turnover boundaries](../../docs/adr/0004-penalty-and-turnover-record-boundaries.md). Reclassify an effective original interception or lost fumble. Split a lost return fumble at its fumble Event. Split preserved action and enforcement where the catalogue requires it. Retain current State copy conventions for continuation records. Recording code associates each appropriate Initial Game State with its Play and assigns its sequence.
- Compute field spots from Event movement in the direction of each Event's Possession Team. Keep a consistent field coordinate across possession changes and express the resulting spot in the resulting Team's direction. Compute Play Yard Gain under the catalogue independently of the state award. Count only effective Events toward score and possession. Retain cancelled Events as history. Tackle assists do not alter movement, score, or possession.
- Apply the supplied elapsed Game Clock seconds once. Validate that time is whole, nonnegative, within the available Clock, and consistent with the branch. When one live action produces multiple records, assign its entire Duration to the last live-action record. Earlier continuation boundaries consume zero seconds. A separate dead-ball enforcement record also consumes zero seconds. This preserves the total without requiring an Event timestamp. Apply NFLRB 4-3 and 4-4 to start and stop conditions. An end-of-action Clock stop is separate from a ready-for-play restart. The simulation owns elapsed time between Plays. Return the completed action's ending Period, Clock value, and Clock status separately from the next Game State when advancing a Period. For example, return Q1 0:00 expired as the action's ending Clock and Q2 15:00 stopped with the carried football situation as the next state.
- Use NFLRB 4-1, 4-2, 4-5, 4-8, and 11-3 for modeled regulation Period and Game transitions. Carry the situation across Q1 and Q3. After the last Q2 Play or required Try, return the Q3 Kickoff Game State directly. The Team that kicked the opening Kickoff receives in Q3. Derive that Team from the existing opening Kickoff record, reset both Teams to three timeouts, and set the stopped Clock to the configured Q3 length. At regulation expiry, complete an untied Game after resolving any required Try. Temporarily, a tie after the final Q4 action and any required Try returns the Q4 state at 0:00, marks regulation ended in the service result, leaves the Game incomplete, and returns an empty next-Play set. Revisit this result when OT is specified. Emit the applicable lifecycle Events under the regulation boundary rules below. At expiry, keep a required Try in the touchdown's Period before advancing or closing the Game. Apply the agreed final-Try omission when its result cannot affect the Game outcome.
- Ordinary scrimmage offers Rush, Pass, Punt, and Field Goal. A required Try offers Extra Point and Two Point Conversion. The scoring Team keeps the Try. NFLRB 11-3-1 places the ordinary kick Try at the opponent's 15 and the run or Pass Try at its 2. Return the applicable setup for each allowed next Play Type. After the Play Sheet selects a type, the caller applies that setup to prepare the Initial Game State. A free-kick setup offers the supported legal choices under NFLRB 6-1-1 and 6-1-6, with only Kickoff for the Game opener. Set the appropriate kick and receiving Teams after scores. After a safety in continuing regulation, set up the existing Kickoff Play Type from the scored-upon Team’s own 20, with the opponent receiving. Use the existing Kickoff Events. NFLRB 6-1-1 and 6-1-2 permit additional kicking methods that are outside Clash’s supported branches. A completed Game offers no Plays.

### Rulebook-generated regulation Events

- Emit End of Period at the end of Q1 and Q3, Halftime at the end of Q2, and End of Regulation at the end of Q4. For an untied result, append End of Game immediately after End of Regulation. Do not emit End of Game for a regulation tie. Close the Period after any required Try. Start-of-Game, start-of-half, Period Extended, and End of Overtime Events are outside this implementation.
- Emit the automatic Two-Minute Warning once in Q2 and Q4. A Play that crosses 2:00 finishes before the warning. For a running Clock that reaches 2:00 between Plays, the timing simulation makes a separate Rulebook call at that instant. The Rulebook stops the Clock and emits the warning without charging either Team a timeout. Simulating the wait and processing Team-requested timeouts are deferred.
- Bind end-of-Play boundaries to the Play that reaches the boundary, after its football Events. A between-Play warning attaches to the preceding Play. Move the Play End marker to the final Event. Preserve the preceding Play's already-adjudicated Duration and ending Clock. For example, a Play ends at 2:08 running, gets the warning appended at 2:00, and the next Play's Initial Game State begins at 2:00 stopped.
- Return generated Events in the same ordered Event records as the supplied Events. A generated boundary Event uses an unused ID and the next order in its owning Play, is recorded, and carries the Possession Team at the boundary before any next-Play setup. Main Player, Related Player, Related Player Team, Event Details, and Event Yards are null. These Events do not change movement, score, possession, Play Type, or action statistics.

### Branch coverage and awards

Cover every sequence and prose variant in the catalogue, including optional tackle assist, own-Team and opponent recoveries, Player-optional branches, and the supported penalty combinations. This table indexes the required adjudication, with NFLRB citations for implementation and expected tests.

| Play Type | Branches and adjudication | NFLRB |
| --- | --- | --- |
| Kickoff | Touchback at the receiving Team's 20 after landing-zone contact, otherwise at its 35 for the supported direct branch. A touchback from a Kickoff originating at midfield awards the 20. Fair catch uses the catch spot. Apply return movement through tackle, out of bounds, touchdown, own recovery, or lost return fumble. Stop the Clock at the end of the free-kick down. | 4-3-1, 4-4(a), 6-1-1, 6-1-5, 7-3-2, 10-2, 11-6-3 |
| Rush | Handoff, direct run, scramble, kneel, inbounds and out-of-bounds endings, touchdown, supported safety, and fumble branches. Apply signed movement and the line to gain. Award a fresh series at the line to gain, using the goal line when it is closer than ten yards. Derive turnover on downs when the fourth Down fails. | 4-4, 7-2, 7-3, 8-7, 11-2, 11-5 |
| Pass | Completion uses the full recorded gain once. Incompletion gives zero movement. Sack applies its loss. Cover supported tackle, out-of-bounds, touchdown and safety endings and recovery after completion, sack, or direct dropback. Effective interceptions and lost fumbles use their outcome classification. | 4-4, 7-2, 7-3, 8-1, 8-7, 11-2, 11-5 |
| Punt | Fair catch, downing and out of bounds use the recorded endpoint. Touchback awards the receiving Team's 20. Apply return and supported fumble branches. A supported block awards the receiving Team possession at the documented punter spot 15 yards back, limited to the kicking Team's 1. | 7-3-2, 9-3, 9-4, 10-2, 11-6 |
| Extra Point | Good awards one. Missed and blocked award zero. Preserve an untimed Try and route to the appropriate ensuing free kick, Period, or Game completion. | 4-3-2(h), 4-8-2(c), 11-3 |
| Field Goal | Good awards three, with Play Yard Gain measured from the kick spot to the goalposts. For new simulated unblocked attempts, Clash sets the kick spot seven yards behind the line of scrimmage, capped at the kicking Team's own 1-yard line, and includes ten yards from the goal line to the goalposts in the attempt distance. An untouched miss with no return awards the opponent its own 20 or the kick spot if farther out. Existing Event Yard semantics and historical made distances are preserved. For every supported missed Field Goal return, start at the receiving Team's own goal line as a Clash simplification and apply the recorded return and fumble movement from there. No additional Event or input is required. A supported block uses the documented holder spot seven yards back, limited to the kicking Team's 1. For good kicks and unsuccessful attempts that do not land in the field of play, respect NFLRB 11-4-2 Note 5's five-second limit where the branch establishes that condition. | 7-3-2, 9-3, 11-4-1, 11-4-2, 11-4-6 |
| Two Point Conversion | Good via handoff, keeper, scramble or completion awards two. Tackle, out of bounds, sack, incompletion, and interception failures award zero. The failed interception produces no normal possession change. All branches are untimed. | 4-3-2(h), 4-8-2(c), 11-3 |
| Onside Kick | Successful recovery retains the kicking Team and starts a series at recovery. Failed recovery changes possession and applies return movement through tackle, out of bounds, or touchdown. Use the catalogue's different starting possession conventions for Kickoff and Onside Kick. The Play Sheet's choice determines which Team is the initial Possession Team for the kick. | 4-3-1, 4-4(a), 6-1-6, 7-3-1(e), 7-3-2 |
| Interception | Retain original Pass opening in the reclassified Play. Apply interception and return movement in their respective directions. Cover ordinary return endings, zero-yard touchback to the 20 with optional tackle, own-Team recovery, and lost return fumble continuation. | 7-3-2, 8-1-3, 8-7, 11-2, 11-6 |
| Fumble | Handle original Rush or Pass losses after the supported openings and losses in a continuation. Apply signed recovery and return movement where recorded. An offensive fumble into the opponent's end zone recovered there by that opponent or sent out behind its goal line awards the opponent its own 20. | 7-3-2, 8-7-3, 11-6 |
| Penalty | Resolve before-snap acceptance, action cancellation, preserved action with separate enforcement, standalone enforcement, known and unknown offsetting, decline, and mixed decline/acceptance. Apply the represented previous, foul, or tack-on spot, the signed award, and the applicable Down effect. | 3-13, 4-3-2(e), 4-4, 7-3, 14-1 through 14-5 and each Foul Name's substantive rule in Rules 4–12 |

For Penalty, cover every supported Foul Name in each applicable context represented by Clash. Cite the substantive provision for each mapping. Use actual signed enforced yards from the accepted Event, including an already reduced half-distance award. Apply them once from the correct baseline. Determine automatic first Down, loss of Down, or replay using the effective action and Foul Name. Retain declined outcomes, and use the existing order and record grouping to associate flags with dispositions where unique. The Rulebook interprets recorded dispositions. Team elections to accept or decline are outside this scope.

### Required facts and representation constraints

Prefer the existing Game State, ordered Events, and prior adjudicated context. The implementation must name the source of each fact below and validate any new input at the service boundary. Prefer action Events as the source of all adjudication facts about that action. Explore a specific Event representation before proposing case-specific call context. Missing information on a supported branch is an input error, not permission to omit that branch. Present the specific case and obtain explicit approval before changing any stored representation or introducing a new Event.

| Fact | Required for |
| --- | --- |
| Spot of an accepted spot foul | Record signed distance from the on-field action’s starting spot on flag.eventYards, in the flag’s Possession Team direction. penaltyAccepted.eventYards retains the actual signed enforcement distance. |
| Accepted flag when genuinely ambiguous | The caller identifies the accepted flag by its position in the ordered action Events. The Rulebook applies its Down and award rules. |
| Current Drive context | The caller supplies the last assigned Drive number and, when active, its Possession Team and last Play order. The Rulebook applies the grouping rules. |
| Opening Kickoff record and regulation Period lengths | Derive the second-half receiver from the opening Kickoff record. Period length determines the new Period Clock. The standard safety-kick origin is the scored-upon Team’s own 20. |

## Testing Decisions

- Use the public adjudication service as the main test seam. Supply pre-Play state and ordered Events without Play IDs. Assert the complete externally observable result, including Play Type, Play ID, participants, Yard Gain, Event assignments, effective possession, spot, Down and line to gain, score, Clock, Period, and allowed next Plays. Expected results come from the cited NFLRB provision or documented Clash convention.
- Use the existing documented branch fixtures, model-adjustment examples, and approved penalty and continuation fixtures. Maintain a branch-to-test matrix with rule citations. Cover the catalogue's prose branches and optional insertions as well as table rows. A missing-input test cannot substitute for successful adjudication of a supported branch.
- Exercise edge cases that change outcomes. Include exact line to gain, short fourth Down, goal-to-go, multiple effective changes of possession, cancelled score and turnover, both Kickoff touchback awards, blocked kicks capped at the 1, unblocked misses either side of the 20, and separate penalty enforcement. Cover known and unknown offsetting, declined penalties, mixed dispositions, and the Player and Team Foul Name variants.
- Exercise game timing at ordinary ends, incomplete passes, scores, possession changes, before-snap and live-ball penalties, Try at positive time and zero, regulation Period transitions, and the tied and untied end-of-regulation cases. Assert separately that split records consume time once and the service returns a single resulting state.
- Verify generated Event order, ownership, identity, fields, Play End marker, and statistics neutrality. Cover Q1, halftime, Q3, tied and untied Q4, Q4 after a required Try, and warnings reached during and between Plays. Assert that the between-Play warning leaves the preceding Play’s Duration and ending Clock intact.
- Exercise Rulebook initialization with controlled toss results for both Teams, then check that the opposite Team receives Q3 after both uninterrupted execution and reload.
- Verify representative whole-Game sequences through existing completed-Game record validation and a real in-memory DuckDB round-trip. Use the shared fixture builders to verify Clock continuity. Keep historical Kickoffs without first-touch data valid and keep both opening touchback regressions. Run the project check pipeline.

## Out of Scope

- NFL situations outside Clash's existing catalogue, including fake Field Goals, fair-catch kicks, unmodeled blocked-kick recoveries or returns, defensive Try scores, excluded return safeties, and unmodeled Kickoff out-of-bounds or short-kick branches.
- Replay review, unrepresented runoff elections, untimed extensions that require new Plays or Clock states, and all overtime adjudication and OT-specific history inputs.
- Play Sheet selection, random generation, Event production, personnel modeling, and simulation of time between Plays.
- Storage schema changes, historical Game JSON migration, new Play Types or on-field Events, past NFL rulesets, and Stats algorithm changes. The five approved regulation boundary Events are in scope and use the current Event fields. Team timeout calls, duplicate boundary requests, and overtime lifecycle Events are deferred.

## Further Notes

The catalogue sets coverage. Cite the NFLRB for the award within that coverage and record any deliberate Clash convention beside it. Preserve the two existing opening-Kickoff cases while extending the service. Historical storage validation and Rulebook adjudication are separate entry points.


## Design Interview Decisions

### Confirmed in the interview

- Q1. Use existing Game State and Events to express missing action facts where possible. Confirm any specific representation change with the user before adopting it.
- Q2a. The caller supplies the last assigned Drive number and, when a Drive is active, its Possession Team and last Play order.
- Q2b. Keep the call simple and general. Defer OT adjudication and OT history inputs.
- Q3. The Rulebook returns allowed next Play Types and their applicable setups. The caller uses the selected setup after the Play Sheet chooses.

- Q4. Derive the distance and untouched-miss spot for new unblocked Field Goals from a fixed seven-yard setup. Preserve the meaning of Event Yards and the actual made-kick distances already stored. Q7 confirms the own-1-yard-line cap used by blocked Field Goals.

- Q5. All missed Field Goal returns start at the receiving Team's own zero-yard line in Clash. Apply recorded return movement from there.

- Q8. Ask the caller to identify the accepted flag by its position in the action Event sequence only when more than one flag could explain the recorded acceptance.

- Q9. Use the existing flag Event Yards for the signed distance from the action starting spot to the foul spot, in the flag's Possession Team direction. Require the value when an accepted spotFoul uses that flag. Use null for the ordinary scrimmage and tack-on examples. Example: from CLE's own 20, flag holding at +15 locates the foul at its own 35. An accepted spotFoul of −10 places the ball at its own 25. Adopt the needed constraints and parser changes in the existing Event fields. No new columns, companion tables, or Event names are required for this decision.

- Q10. For a split live action, assign all elapsed Clock seconds to the last live-action Play record. An Interception with a lost return fumble in an 11-second action records zero seconds on the Interception and 11 on the continuation Fumble. Separate dead-ball enforcement has zero Duration.

- Q11. The Team that kicked off in Q1 receives in Q3. The Rulebook generates the Q3 Kickoff state itself, using the opening receiver selected by its pregame coin toss. The existing opening Kickoff records the result. This matches all 272 saved Games (144 away-to-home, 128 home-to-away). No new Event or stored field is needed.

- Q12. The next Game State is ready for the new Period. Report the completed action’s ending Clock separately if that boundary resets it. A required Try stays in the touchdown’s Period.
- Q13. After a safety, use the existing Kickoff Events. The scored-upon Team kicks from its own 20 and the opponent receives. Other safety-kick methods are outside this implementation.

- Q14 and Q14a. The Rulebook simulates one pregame toss and returns the opening Kickoff Game State. It retains the opening receiver for the Game. On reload, it restores the result from the existing opening Kickoff record. There is no new stored field, per-Play argument, repeat toss at halftime, or requirement for a deterministic draw keyed to Game identity. Adjudication after initialization remains deterministic given the Game context and action.

- Q15. Temporarily return a tied Q4 at 0:00 as regulation ended, Game incomplete, with no next Play Types. Revisit this when overtime is specified.

### Deferred

- Overtime adjudication and End of Overtime specifics remain deferred.

- Team-requested timeouts (Q18), duplicate boundary requests (Q24), and the simulation of time between Plays.

### Confirmed generated-Event decisions

- Q17 and Q19. The Rulebook emits the five regulation boundary Events listed above. End of Overtime awaits OT rules.
- Q20 and Q22. Attach an end-of-Play boundary to the Play that triggers it. Attach a between-Play warning to the preceding Play without changing its Duration or ending Clock.
- Q21. The timing simulation reports the between-Play 2:00 boundary to the Rulebook. A live Play finishes before the warning is emitted.
- Q23. Boundary Events use the effective Possession Team at the boundary and null Player references, Event Details, and Event Yards.

### Confirmation

The user confirmed the complete regulation scope. The deferred topics are outside this implementation.
