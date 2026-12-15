# Rulebook

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.27        | Draft  | 2026/12/15   |

## Service contract

The [Rulebook](../../GLOSSARY.md) receives the pre-Play Game State values, all ordered Events from one completed on-field action, the elapsed Game Clock seconds for that action, the starting Play Type selected by the Play Sheet, and the last used Play ID. It interprets the Events in order and can judge or qualify their outcomes. It deterministically returns the Play records, the resulting Game State, and the set of allowed Play Types for the next Play. It adds no football Events. It ignores an `injury` Event: it adjudicates the action without it, then records it last on the action's final Play (see [Injury](./PLAY-TYPES.md#injury)). It adds Clock Events on separate Clock Plays where applicable. The Game State values it receives and returns carry neither a Play ID nor a Game State sequence. The caller uses the returned Play ID to associate the pre-Play Game State with its Play record. The recording code assigns the Game State sequence. For the opening Kickoff, the caller supplies last used Play ID 0, the Rulebook assigns Play ID 1, and the recording code assigns sequence 1 to the pre-Kickoff Game State. The next ordinary Play and its Initial Game State use 2.

One on-field action can produce multiple Play records. An Interception followed by a lost Fumble during the return produces linked Play records and one resulting Game State after the whole action. The caller must supply the last used Play ID explicitly, using 0 for the opener. The Rulebook assigns consecutive Play IDs and returns the mapping from input Events to the Play records it produces. Input Events arrive in action order without preassigned Play IDs. The records follow the existing [continuation boundaries](../adr/0004-penalty-and-turnover-record-boundaries.md).

The Rulebook determines field position, Down, score, effective changes of possession from recorded possession-change Events, the end-of-Play Clock and its status, and whether the Period has ended. The simulation handles elapsed time between Plays and establishes the next Play's Initial Game State.

For a new Game, the Rulebook simulates one pregame coin toss and returns the opening Kickoff state for the selected receiving Team. On reload, the recorded opening Kickoff supplies that Team. The opening set contains only Kickoff. The [Play Sheet](../../GLOSSARY.md) selects from the allowed Play Types during the Game. A completed Game has an empty set.

## Regulation Kickoff touchbacks

The Rulebook adjudicates opening and later regulation Kickoff touchbacks. Each adds a Kickoff Play and assigns its Events to the next Play ID. The resulting Game State has the receiving Team at first and ten with the Clock stopped.

| Ordered Events | `kickFirstTouch.eventDetails` | Result |
| --- | --- | --- |
| `kickoff → kickFirstTouch → touchback` | `landingZone` | Receiving Team's 20 |
| `kickoff → kickFirstTouch → touchback` | Null | Receiving Team's 35 |
| `kickoff → kickFirstTouch → kickoffReturn → tackleInbounds` | `landingZone` | A Kickoff fielded at the 8 with a 20-yard return ends at the 28. |

Use the [2026 NFL Rulebook (NFLRB)](https://operations.nfl.com/rules-officiating/2026-nfl-rulebook) as the authority for football adjudication. Rules 6-1-5 and 11-6-3 award the receiving Team its own 35-yard line when a normal opening Kickoff reaches the end zone without first touching the ground or a Player in the landing zone and is downed there. A kick that first touches in the landing zone and then results in a touchback is awarded at the 20. From midfield, both first-touch branches award the 20.

Add a `kickFirstTouch` Event to every Kickoff Event branch so the Rulebook can distinguish the cases from the action history. Use Game State and Events to represent adjudication facts. Place it immediately after `kickoff`. Set `eventDetails` to `landingZone` when the kick first touches the ground or a Player in the landing zone, and to null otherwise, including when it goes out untouched. This detail changes the next starting spot only on a touchback. A standard Kickoff touchback awards the receiving Team its own 20 with `landingZone` and its own 35 with null. Existing fair catch and return outcomes keep their current rules. The Event has null Player references and Event Yards, retains the receiving Team as Possession Team, is recorded, and is neither Play Start nor Play End.

For the direct-to-end-zone opener, the receiving Team starts first and ten at its own 35, with 65 Yards To Goal and the Clock still stopped at 15:00 in Q1. Rule 4-3-1 governs Clock start. Rules 7-3 and 11-6-3 govern the new series. Rush, Pass, Punt, and Field Goal are allowed scrimmage actions. Rules 8-1-2, 9-1-1, and 11-4 govern the pass and kick options.

## Conversions

The Play Sheet chooses Extra Point or Two Point Conversion after a touchdown. The touchdown result offers both, with the scoring Team in possession at the opponent's 15 for the kick and at its 2 for a run or pass (NFLRB 11-3-1). The Conversion's starting Play Type tells the shared Event interpretation which Conversion it is, because a Two Point Conversion reuses Rush and Pass openings.

A good Extra Point scores one and a successful conversion scores two (11-3-2). Missed, blocked, stopped, incomplete, and intercepted attempts score nothing. An intercepted conversion records no possession change, so the scoring Team still kicks next. A successful conversion's movement must reach the goal line and a stopped one must end short of it.

Every Conversion is untimed (4-3-2(h)). It requires zero elapsed seconds and keeps the stopped Clock, or the expired Clock at 0:00 after a touchdown that ended the Period. The Conversion stays in the touchdown's Drive when that Drive's Team scored and is otherwise a Transition Play. With time remaining, the result offers a Kickoff, with the opponent receiving at 35 Yards To Goal, and an Onside Kick, with the kicking Team in possession at 65 (6-1-1, 6-1-6).

## Scrimmage turnovers

The shared Event interpretation reads a scrimmage action as one or more Play groups. A lost fumble by a returner closes the current group and starts a continuation Fumble at that `fumble` (ADR-0004). The Rulebook assigns consecutive Play IDs to the groups. It numbers each group's Events from 1 and marks its first and last Events. The earlier rows record zero seconds and a running Clock. The last row carries the whole elapsed time and the action's ending Clock. Only the first row belongs to the Drive.

Field position follows effective movement in the starting Team's direction across every change of possession (NFLRB 7-2, 8-7, 11-2). The Rulebook expresses the spot in the direction of the Team holding the ball at the end. An effective interception or lost fumble reclassifies the original row. Own-Team recoveries keep the Rush or Pass. An interception or offensive-fumble touchback awards the Team in possession its own 20 (7-3-2, 8-7-3, 11-6). Its Play Yard Gain follows that award. A return touchdown scores for the returning Team, which then chooses its Conversion.

Whoever holds the ball after a change of possession during the down starts a new series, even the original offense (7-3-1(c), 7-3-2(b)). A fourth down that ends short of the line to gain gives the opponent first and ten at the dead-ball spot, or goal to go inside its opponent's 10 (3-2-3(d), 7-3-2(a)). The Rulebook adds no Event for it. Any change of possession, including turnover on downs, stops the Clock (4-4(i)).

A runner out of bounds stops the Clock (4-4(c)), but it restarts on the referee's ready signal, so the Clock is running at the next snap (4-3-2(a)). It waits for the snap after a change of possession, after the first half's two-minute warning, and in the last five minutes of the second half. The Rulebook treats the runner as out of bounds in those windows when the Play ends at or under 2:00 in Q2, or 5:00 in Q4, with at most 10 elapsed seconds. A longer Duration means the Clock ran after the ready signal.

## Kicks

Kickoff, Onside Kick, Punt, and Field Goal Events share the scrimmage return, own-recovery, and continuation readers in the shared Event interpretation. A Kickoff or Onside Kick is a Transition Play. A Punt or Field Goal belongs to the kicking Team's Drive. A continuation Fumble after a lost return fumble has no Drive. Every kick ends with the Clock stopped (NFLRB 4-4(a), 4-4(i)). The Team awarded the ball starts a new series (7-3).

| Kick | Outcome | Award |
| --- | --- | --- |
| Kickoff | Fair catch | The catch spot (10-2-4). No Game Clock time runs (4-3-1(c)). |
| Kickoff | Return | The return's end, or a touchdown |
| Kickoff | Touchback | The receiving Team's 20 or 35, as above (6-1-5). A safety kick from the 20 follows the same rule. |
| Onside Kick | Successful | The kicking Team at the recovery spot (7-3-1(e)) |
| Onside Kick | Failed | The receiving Team at the return's end, or a touchdown |
| Punt | Fair catch, downed, or out of bounds | The receiving Team at the punt's end |
| Punt | Touchback | The receiving Team's 20 (11-6) |
| Punt | Block | The punter's spot 15 yards behind the line, never behind the kicking Team's 1 |
| Punt | Return | The return's end, or a touchdown |
| Field Goal | Good | Three points. The Play records the distance from the kick spot, normally eight yards behind the line and never behind the kicking Team's 1, plus the 10-yard end zone (11-4-1). At most five seconds run (11-4-2 Note 5). The scorer kicks next (11-4-6). |
| Field Goal | Unreturned miss | The receiving Team at the kick spot, or its 20 when the kick spot is inside the 20 (11-4-2) |
| Field Goal | Block | The holder's spot normally eight yards behind the line, never behind the kicking Team's 1 |
| Field Goal | Returned miss | Starts at the receiving Team's own goal line (Clash convention) and ends at the return's end |

New Kickoffs require `kickFirstTouch` in every branch. Historical stored Kickoffs without it remain valid.

## Clock transitions

The Game service emits a separate Clock Play when an adjudicated action reaches a Period boundary, warning, or overtime decision. Save the returned `clockInitialState` for that Play. The action retains its own Duration, Events, and ending Clock. On a Period change the service also returns the Clock at the end of the closing Period. The standalone action adjudicator interprets only the action.

| Transition | Clock Events | Result |
| --- | --- | --- |
| Q1 or Q3 expires | `endOfQuarter` | Carry the situation and any next-Play setups into the next Period with its full, stopped Clock. |
| Q2 expires | `endOfHalf → halftime` | Set up Q3 with the opening Kickoff receiver now kicking and three timeouts per Team. |
| Q4 expires, tied | `endOfRegulation` | Set up the overtime Kickoff with a stopped 10:00 Clock and two timeouts per Team. |
| Q4 expires, untied | `endOfRegulation → endOfGame` | Complete the Game at Q4 0:00. |
| A Q2, Q4, or OT live action reaches or crosses 2:00 | `twoMinuteWarning` | An instantaneous warning stops the Clock when the action ends and play continues. |
| A running Q2, Q4, or OT Clock reaches 2:00 between Plays | `twoMinuteWarning` | The warning owns the running time to 2:00 and stops the Clock there. |
| A Team calls Timeout | `timeout` | Stop the Clock and charge the calling Team. Preserve possession, Down, field position, and the score. |
| Overtime is decided or expires | `endOfOvertime → endOfGame` | Preserve positive time on a stopped Clock or record an expired Clock at zero. |

Use `adjudicateClock` for a between-Play warning, Team Timeout, standalone Period expiry, or supplied overtime closure. Pass the preceding ending Game State, last Play ID, current Drive context when applicable, and existing next-Play offerings when they differ from the default. Timeout is available to either eligible Team while time remains and is the only selectable Clock action. Automatic milestones already reached take priority. The warning never charges a timeout. A required untimed Conversion stays before Period closure. The Rulebook keeps the existing rule for omitting a final Conversion when it cannot change the result.

## Regular-season overtime

The visiting Team calls the overtime toss (NFLRB 16-1-2). Clash uses the selected Team as the receiver and opens overtime with an ordinary Kickoff. Overtime uses fourth-quarter timing and lasts one Period of at most ten minutes. At 0:00 the leader wins or the Game ends tied (16-1-3).

After the overtime Kickoff, pass the recorded overtime Plays and Events in `overtimeHistory` to `adjudicatePlay` and `adjudicateClock`. Include every overtime Play through the preceding Play, in Play order. The Rulebook recovers possession opportunities from those records whether the Game is new or reloaded.

The initial scoring Team ordinarily gives its opponent an opportunity to answer. A safety by the kicking Team during the receiving Team's opening possession ends the Game. A free kick gives the receivers their opportunity even when the kicking Team recovers it. If the receiving Team fails to score on its opening possession or both Teams finish their opportunities tied, the next score wins. The Rulebook considers the whole deciding action, including any return and resulting score. After a deciding touchdown, the Rulebook offers an extra point or two-point conversion only if the attempt can still affect the result (16-1-3 and 16-1-5).


## Penalties

The Rulebook applies the recorded dispositions. Choosing to accept or decline is outside its scope. The shared Event interpretation owns the supported outcome combinations, flag-to-acceptance association, and the Down exceptions, so record validation uses the same rules.

| Recorded shape | Records | Enforcement |
| --- | --- | --- |
| Flag and acceptance before the snap | One untimed Penalty Play | From the previous spot. A free kick is replayed from the enforced kick spot (6-1-3), with Kickoff and Onside Kick setups. |
| Every action Event cancelled, then an acceptance (`scrimmage`) | One Penalty Play holding the whole history, with the action's elapsed time | From the previous spot. A cancelled score or turnover awards nothing. |
| Offsetting, with both flags | One Penalty Play with a Yard Gain of 0 | The Down is replayed (14-1-2-Item 8). |
| Declined fouls only | The action's own records, with the flags and declines left in place | None. The action's Clock is unchanged. |
| Every action Event cancelled, then a `spotFoul` acceptance | One Penalty Play holding the whole history | From the foul spot (14-1-1). Its Yard Gain is the movement from the previous spot. |
| A Punt stands, then a `kickEndOrFoulSpot` acceptance | The Punt's records, with the return after the foul cancelled, then an untimed Penalty Play | NFLRB 9-5-1-Item 4: the receiving Team fouled during the kick, after the `punt` Event and before its `possessionChange`, and kept the ball. Enforced from whichever of the end of the kick and the foul spot is worse for the receivers; a foul in their end zone counts at their 20. The receivers get first and 10. |
| Action stands, then a `spotFoul` acceptance | The action's records, then an untimed Penalty Play holding the acceptance | From the foul spot. Return Events after the foul may be cancelled; the ball then starts the Penalty Play where the recorded Events left it. |
| Action stands, then a `tackOn` acceptance | The action's records, then an untimed Penalty Play holding the acceptance and any later flag | From the end of the action. The result returns `enforcementInitialState` for that Play. |
| A score stands, then a `tackOn` acceptance | The scoring Play's records, then an untimed Penalty Play whose Possession Team is the Team that next has the ball | NFLRB 14-2-3 and 11-3-3: enforced on the next Play. After a touchdown it moves the extra point and two-point conversion spots; the Penalty Play stays in the touchdown's Drive when the scorer holds it. After any other score it moves the free kick, and the Penalty Play belongs to no Drive. |

The Down after enforcement follows NFLRB 14-1-2:
- After a change of possession during the down, including any Kickoff, the Team holding the ball has first and 10 (Item 6).
- A Team B foul gives first and 10 (Item 5). The exceptions are offside, neutral zone infraction, delay of game, illegal substitution, too many men on the field, and defensive illegal formation during a scrimmage kick. Those keep the Down unless the distance reaches the line to gain.
- A Team A foul keeps the Down and the line to gain (Items 1, 3, and 4).
- No supported Foul Name carries a loss of Down (Item 2). `illegalTouching` is enforced as 8-1-8(a): five yards at the previous spot.

Fouls during an extra point or two-point conversion follow 11-3-3. A declined foul leaves the attempt standing. An accepted foul that cancels the attempt replays it: the Play Sheet may choose either option, the attempted one from its own spot and the other from its standard spot (the 15 or the 2). The recorded yards apply to each spot; applied to the other option, a gain is limited to half the distance to the goal (14-2-1). The attempt stays untimed. A foul enforced with the score standing moves the Kickoff, as above.

A replayed free kick is enforced from the previous spot (14-5-2-Item 1, Exception 1), so a `spotFoul` acceptance that cancels a Kickoff or Onside Kick is rejected.

Enforcement uses the signed yards on `penaltyAccepted` once. Those yards already include any half-distance reduction (14-2-1). A result that would cross a goal line is rejected. Outcomes do not link to flags. The accepted flag is the one whose Team the yards penalize; for a spot foul, it is the flag that records the foul spot. When both flags fit, the caller passes `acceptedFlagIndex`. Every enforcement ends with the Clock stopped (4-3-2(e)). A tack-on without a change of possession stays in the Drive. Enforcement after a change of possession, or on a free kick, has no Drive.

When a Down expires the Clock, Clash closes the Period even after an accepted defensive foul or offsetting fouls. A required extra point or two-point conversion still comes before closure. If the action stands at 0:00, Clash drops separate enforcement and preserves the action's result. The next Period starts without that enforcement, and any required extra point or two-point conversion uses its standard spot. If a foul cancels the attempt at 0:00, its Penalty Play retains the cancellation and assessed penalty yards. The attempt adds zero points, and the Period closes without a replay or a change to the next kickoff spot.

Clash rejects spot fouls that cancel a return touchdown. Only tackle and out-of-bounds return endings can be cancelled.

## Appendix: Revision History

| Version | Date       | Summary of Changes                |
| ------- | ---------- | --------------------------------- |
| 0.27 | 2026/12/15 | Use the recorded holder’s spot for Field Goals. |
| 0.26 | 2026/12/09 | Ignore `injury` Events, recording each last on the action's final Play. |
| 0.25 | 2026/12/07 | Offsetting always has its two flags. |
| 0.24 | 2026/12/06 | Say Conversion instead of Try. |
| 0.23 | 2026/12/05 | Adjudicate regular-season overtime from recorded Plays and Events. |
| 0.22 | 2026/12/05 | Close the Period after a cancelled extra point or two-point conversion at 0:00. |
| 0.21 | 2026/12/05 | Close Periods after fouls at 0:00 and drop separate enforcement at expiry. |
| 0.20 | 2026/12/05 | Record standalone Clock Plays and expose explicit Clock transitions. |
| 0.19    | 2026/12/05 | Adjudicate fouls during an extra point or two-point conversion (11-3-3) and enforcement after a score (14-2-3); reject a `spotFoul` re-kick (14-5-2). |
| 0.18    | 2026/12/05 | Restart the Clock on the ready signal after a runner goes out of bounds outside the late windows (4-3-2(a)). |
| 0.17    | 2026/12/05 | Enforce receiving-team fouls during a Punt with `kickEndOrFoulSpot` (9-5-1-Item 4). |
| 0.16    | 2026/12/05 | Enforce spot fouls from the foul spot on the flag (spec Q9), including a cancelled return. |
| 0.15    | 2026/12/05 | Adjudicate penalties under NFLRB 14-1-2, except spot fouls, Try fouls, and Period extension. |
| 0.14    | 2026/12/05 | Add regulation Period transitions, halftime, regulation end, final-Try omission, and the five boundary Events. |
| 0.13    | 2026/12/05 | Adjudicate Kickoff and Onside Kick returns, Punts, and Field Goals. |
| 0.12    | 2026/12/05 | Adjudicate scrimmage turnovers, split return fumbles, and turnover on downs. |
| 0.11    | 2026/12/05 | Adjudicate Extra Points and Two Point Conversions. |
| 0.10    | 2026/12/05 | Describe Rulebook initialization and later regulation Kickoff touchbacks. |
| 0.9     | 2026/12/05 | Show both opening touchback cases and a return. |
| 0.8     | 2026/12/05 | Define the remaining first-touch Event fields. |
| 0.7     | 2026/12/05 | Define the two first-touch details and the touchback awards. |
| 0.6     | 2026/12/05 | Confirm how the caller records the opening Game State. |
| 0.5     | 2026/12/05 | Keep Game State record numbering outside the service. |
| 0.4     | 2026/12/05 | Require a first-touch Event in every Kickoff branch. |
| 0.3     | 2026/12/05 | Require an explicit opening Play ID input and cite NFLRB adjudication. |
| 0.2     | 2026/12/05 | Define the first case and record numbering. |
| 0.1     | 2026/12/05 | Record the agreed service contract. |
