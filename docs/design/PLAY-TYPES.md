# Play Types

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.61        | Draft  | 2026/12/01   |

This design follows the [glossary](../../GLOSSARY.md), [conceptual model](./CONCEPTUAL-MODEL.md), and [data-first approach](./01-A-data-first-approach-to-domain-modeling.md). It defines the confirmed Event sequences, participant assignments, Yard Gain conventions, and Drive grouping for eight Play Types. Generation algorithms and probabilities remain deferred.

## Scope

The Play Types are Kickoff, Rush, Pass, Punt, Extra Point, Field Goal, Two Point Conversion, and Onside Kick, presented in that order.

Penalties are out of scope. The sequences define recorded actions and outcomes; generation rules are deferred.

`tmp/week-1-play-progressions.md` provides examples and inspiration. Its progressions are incomplete, and its Event names and shapes do not prescribe Clash's model.

Each Play Type has Event and base-branch Play participant tables, supplemented by the shared optional assist and own-recovery expansions.

## Shared rules

For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, the kicking Player may have Detailed Position K or P, without injury or roster-shortage conditions. Both retain Player Position K and Player Unit kicking. Kicker and punter in participant tables describe the action performed. Punt still requires the kicking Player to receive the snap; Field Goal and Extra Point retain their holder and same-Team OL snapper rules.

### Conversion Clock

Every Conversion is untimed and records zero game-clock seconds. With positive time remaining, its Initial Game State and after-Play Clock status are stopped, preserving the same time. At zero, both are expired. An expired Clock has no time remaining but may still permit a required Conversion.

A zero-clock Conversion immediately follows its Team's touchdown that consumed the Period's remaining time. It remains in the touchdown's Period, including OT, before the Rulebook advances the Period or completes the Game. A Conversion cannot be deferred into the next Period. If play continues after an expiring touchdown, the next recorded Play must be its Conversion; omitting it is permitted when the touchdown is the last Play. Every other Play Type requires positive initial Clock time.

The Rulebook decides whether the Game ends after the touchdown or a Conversion is required. It omits a final try whenever the try cannot affect the outcome, including an already-determined win or a deficit of at least three. Record validation does not infer complete overtime outcomes from scores alone. Multiple overtime Periods and final Game States with positive Clock time remain deferred.

For Punt, Extra Point, and Field Goal snaps, any Player with Position OL may snap: LT, LG, C, RG, RT, or LS. The snapper must belong to the kicking Team, but may belong to either the offense or kicking/punting Player Unit. This eligibility does not change the Player’s Detailed Position or Player Unit. The snapper remains the Related Player; the punter or holder remains the Main Player on the snap.

Play Type describes the original action that occurred. A QB scramble after a dropback is Rush; sacks and direct dropback fumbles remain Pass. Later turnover returns do not change the original-action classification. Two Point Conversion retains its conversion classification regardless of whether the action is a run, pass, sack, or turnover.

Every Event records possession immediately before that Event. Main Player belongs to that Possession Team. Related Player can belong to either participating Team; when both Players are present, they are distinct. Named roles in the tables are required unless marked optional. None means an explicitly null reference.

`fumbleRecovered` means the Team that committed the immediately preceding fumble recovers it; `fumbleLost` means its opponent recovers it. Recovery and `possessionChange` Events have no Main Player and record the gaining Player as Related Player. Subsequent Events use the changed possession. When possession is awarded without a recovering Player, both Player references on possession change are null. Two Point Conversion explicitly omits possession-change Events on turnovers.

Use fumble Events rather than a separate muff Event. Each Play Type defines whether fumbles, recoveries, and returns are allowed. Playerless `tackleInbounds` Events mark specified recoveries that end the action without subsequent movement. Other tackle Events require the ball carrier and opponent. An action-ending Event can be followed by a scoring or conversion-result Event; only the final listed Event has the Play End marker. The first listed Event has the Play Start marker.

The Rulebook determines turnover on downs from the completed Play and Initial Game State; there is no `turnoverOnDowns` Event. It interprets scoring Events rather than adding Events to a completed Play.


### Optional Tackle Assist

Every named `tackleInbounds` or `tackleOutbounds` in any branch may be immediately preceded by one `tackleAssist`. This includes sacks, returns, tackles before safety or touchback, and conversions. The assist repeats the tackle's Main Player and Possession Team, names a different opposing tackler as Related Player, and has null Event Yards. It is neither Play Start nor Play End. Playerless tackles cannot have assists. This intentionally limits representation to two tacklers; branch tables below omit the optional insertion.

### Own-team recovery movement

Every `fumbleRecovered` in Rush, Pass, Two Point Conversion, Punt, and Field Goal records required signed whole-number Event Yards. It measures the recovering Player's movement after securing the ball, relative to the recovery spot. Positive means forward, negative means backward, and zero means no movement; null is invalid. Own-team refers to the Team that committed the immediately preceding fumble, including a defending Team during a return. The Event retains no Main Player and names the recoverer as Related Player. Separate loose-ball travel remains omitted.

Nonzero recovery movement uses a named `tackleInbounds`, `tackleOutbounds`, or `playerOutbounds` ending. Only forward recovery movement may end directly in a scoring outcome; backward movement cannot score directly. Endings use the recoverer as carrier, and tackles name an opposing tackler and may have an assist. Playerless `tackleInbounds` is permitted only for exactly zero movement; named zero-movement endings remain valid. Safeties after own recovery remain excluded: with field-position context, reject movement reaching or crossing the recovering Team's own goal line. Keep the opposing goal-line bound, requiring a scoring outcome when that line is reached. Conversion scoring uses `twoPointConversionGood` instead of `touchdown`.

An own recoverer may fumble again, including after backward movement, with at most two fumbles per Play. Recovery of a second own-team fumble may record signed movement but cannot lead to a third fumble. `fumbleLost` branches and their return restrictions remain unchanged. Expand each existing `fumbleRecovered → tackleInbounds` suffix using these rules, retaining the original Play participant assignments. This shared expansion and the optional assist rule supplement the base branch tables below. They also apply recursively to the second permitted fumble.

Rush and Pass include this signed movement in net Play Yard Gain in the starting Team's direction. Other Play Types keep their existing Play Yard Gain rules. The Rulebook determines resulting Game State; no cross-record field-position equality is required, because penalties may affect awarded position.

### Drive grouping

Kickoff and Onside Kick are Transition Plays outside all Drives. Their `driveNumber` and `playOrder` are null together. Global Play numbering includes transitions; Drive numbering skips them. The following scrimmage Play starts a new Drive assigned to the Team with possession.

A conversion stays in the touchdown Drive when that Drive's Team scored. An Extra Point or Two Point Conversion following a transition-play touchdown or a defending-Team return touchdown is also a Transition Play. The scoring return remains in its original Drive when it began as a Drive Play. These rules preserve the common starting Possession Team within each Drive. See [ADR-0003](../adr/0003-transition-plays-outside-drives.md).

### Yard Gain

Event Yards is measured in that Event's Possession Team's direction. Movement Events record the distance before the next distinct action; completion includes movement after the catch. Ending and scoring Events have null Event Yards. Incomplete passes instead record intended depth, a signed whole number or null when unknown, with no field-position cap; depth does not contribute to movement. Play Yard Gain follows the table below, rather than a universal sum of Event values.

| Play Type | Play Yard Gain |
| --- | --- |
| Kickoff | Null |
| Rush | Net field movement in the starting Team's direction; −1 or −2 for kneel |
| Pass | Net field movement in the starting Team's direction |
| Punt | Null |
| Extra Point | Null |
| Field Goal | NFL kick distance when good; null when missed or blocked |
| Two Point Conversion | Null |
| Onside Kick | Null |

Rush and Pass use the Rulebook's awarded position for touchback Play Yard Gain. Event distances remain separate statistical or movement components; an 8-yard run followed by an opponent's 20-yard return gives -12 Play Yard Gain.

## Kickoff

Fumbles and safeties are out of scope for Kickoff. Kickoff retains its receiving-Team-control restriction. Onside Kick is a separate Play Type with different rules, defined below.

The basic receiving branches are `kickoff` followed by `touchback`, or `kickoff` followed by `kickoffReturn`. A return can gain zero yards. A bare `kickoff` is incomplete. Kickoff has no Snap. The receiving Team has possession from the Initial Game State.

Return endings are explicit Events rather than details hidden in `kickoffReturn`. Touchdowns also use an explicit Event rather than the source's `td` flag.

`kickoffReturn` implies that the receiver secured the kick. No separate catch Event is required. Its Main Player is the returner.

`kickoff.eventYards` records signed kick travel in the receiving Team's direction of attack. Travel toward the receiving Team's own goal line is negative. Return Event Yards is positive toward its opposing goal line.

`touchdown` ends the Play and records the scorer as Main Player. Its Event Yards is null because the preceding movement Event accounts for the distance.

`fairCatch` ends a no-return branch and records the receiver as Main Player. The Rulebook determines the resulting field position.

### Event participants

All Kickoff Events retain receiving-team possession. Named participant roles below are required; None means an explicitly null reference.

| Event | Main Player | Related Player | Event Yards |
| --- | --- | --- | --- |
| `kickoff` | None | Kicker | Signed kick travel |
| `touchback` | None | Kicker | Null |
| `fairCatch` | Receiver | None | Null |
| `kickoffReturn` | Returner | None | Signed return distance |
| `tackleInbounds` | Returner | Tackler | Null |
| `tackleOutbounds` | Returner | Opponent forcing the exit | Null |
| `playerOutbounds` | Returner | None | Null |
| `touchdown` | Scorer | None | Null |

The Play records the returner or fair catcher as Main Player when present, the kicker as Related Player, and null Yard Gain. A touchback Play has no Main Player. Event distances do not imply a summed Play Yard Gain.

### Branch participants

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `kickoff → touchback` | None | Kicker |
| `kickoff → fairCatch` | Receiver | Kicker |
| `kickoff → kickoffReturn → tackleInbounds` | Returner | Kicker |
| `kickoff → kickoffReturn → tackleOutbounds` | Returner | Kicker |
| `kickoff → kickoffReturn → playerOutbounds` | Returner | Kicker |
| `kickoff → kickoffReturn → touchdown` | Returner, who is the scorer | Kicker |

## Rush

Rush includes handoff runs, QB keepers, scrambles, and kneels.

Allowed openings are `snap → handoff → run`, `snap → run` for a QB keeper, `snap → dropback → run` for a QB scramble, and `snap → kneel`. Kneel ends the Play.

An ordinary run ends with `tackleInbounds`, `tackleOutbounds`, `playerOutbounds`, or `touchdown`. The run records movement and the ending Event has null Event Yards. A fumble branches before an ending Event.

Either Team can recover a fumble, with at most two fumbles in the same Play. `fumbleReturn` applies exclusively when the recovering Team differs from the Play's starting Possession Team. Own-team recovery uses the shared recovery-movement rules, including named endings or a playerless tackle for zero movement.

After a second fumble, own-team recovery may record signed movement under the shared rules. Opponent recovery ends with a playerless `tackleInbounds`, with `possessionChange` first. No further `fumbleReturn` follows a second fumble.

Both recovery Events record possession immediately before recovery. When recovery changes possession, `possessionChange` follows before further movement or the ending Event. It retains the old Possession Team; subsequent Events use the new Possession Team. This also applies when the starting Team recovers a second fumble from its opponent.

Rush fumble Events have null Event Yards. Movement comes from `run`, `fumbleReturn`, and own-recovery movement; separate loose-ball travel is omitted.

An opponent's recovery of the first fumble leads to `fumbleReturn`, including a zero-yard return, before an ending or second fumble, except on the touchback branch below. Its ordinary endings are `tackleInbounds`, `tackleOutbounds`, `playerOutbounds`, and `touchdown`. The returner is the Main Player; tackle endings identify the opposing tackler as Related Player. Ending Event Yards is null.

Rush includes safeties after the original run, recorded after `tackleInbounds`: `snap → handoff → run → tackleInbounds → safety`, or the QB-keeper or scramble equivalent. In this branch the tackle is not the final Event; safety ends the Play. Safety records the ball carrier as Main Player, no Related Player, and null Event Yards. Touchdowns retain the direct `run → touchdown` sequence. Safeties after fumble returns and kneels are excluded. Kneel ends the Play without a tackle Event.

Loose-ball touchbacks include an offensive fumble into the opponent's end zone recovered by the opponent without a return, and an offensive fumble through the opponent's end zone and out of bounds without recovery.

Touchback Event Yards is null. The recovered branch has no return or tackle, overriding the usual requirement for a return after opponent recovery. The unrecovered branch has no recovery Event; both Players on its `possessionChange` are null. That Event retains the old Possession Team, and touchback records the newly awarded Team.

All other modeled Rush fumbles require recovery. Unrecovered fumbles out of bounds elsewhere on the field are excluded.

Touchbacks apply only to the original rushing fumble. Touchbacks after a fumble return are excluded.

Play participant assignments remain unchanged through recoveries and possession changes. Play Type remains Rush even when the opponent recovers and returns a fumble.

Rush fumbles occur after `run`, `fumbleReturn`, or an `fumbleRecovered`, not during `snap`, `handoff`, or `kneel`.

Rush Play Yard Gain records net field movement in the starting Possession Team's direction of attack, consistent with the Play belonging to that Team's Drive. An original 8-yard run followed by an opponent's 20-yard return records -12 on the Play, +8 on `run`, and +20 on `fumbleReturn`. Event distances remain relative to each Event's Possession Team. On a touchback, Play Yard Gain uses the Rulebook's awarded position, although the touchback Event has null Event Yards.

Kneel Event Yards and Play Yard Gain are equal and exactly −1 or −2. A kneel reaching or crossing the offense's own goal line is invalid; kneel safeties remain excluded.

### Event participants

| Event | Main Player | Related Player | Event Yards |
| --- | --- | --- | --- |
| `snap` | QB | Center | Null |
| `dropback`, scramble opening | QB | None | Null |
| `handoff` | Runner receiving the handoff | QB | Null |
| `run` | Runner | None | Signed run distance |
| `kneel` | QB | None | −1 or −2 |
| `fumble` | Fumbling Player | Opponent forcing it, optional | Null |
| `fumbleRecovered` | None | Recovering Player | Signed recovery movement |
| `fumbleLost` | None | Recovering Player | Null |
| `possessionChange` | None | Recovering Player; None for unrecovered touchback | Null |
| `fumbleReturn` | Returner | None | Signed return distance |
| `tackleInbounds`, ordinary | Ball carrier | Tackler | Null |
| `tackleInbounds`, after recovery that ends action | None | None | Null |
| `tackleOutbounds` | Ball carrier | Opponent forcing them out | Null |
| `playerOutbounds` | Ball carrier | None | Null |
| `touchdown` | Scorer | None | Null |
| `safety` | Ball carrier | None | Null |
| `touchback`, recovered fumble | Recovering Player | None | Null |
| `touchback`, unrecovered fumble | None | None | Null |

### Branch participants

A starts the Play with possession; B is its opponent. P expands to `snap → handoff → run`, `snap → run`, or `snap → dropback → run`. Named roles are required except the optional fumble forcer. None means null. Recovery annotations identify the recovering Team. Each branch ends on its last listed Event. The base recovery-ending tackles shown here are playerless; shared recovery expansions also permit named endings.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `P → tackleInbounds` | Original runner | Handoff QB or None |
| `P → tackleOutbounds` | Original runner | Handoff QB or None |
| `P → playerOutbounds` | Original runner | Handoff QB or None |
| `P → touchdown` | Original runner | Handoff QB or None |
| `P → tackleInbounds → safety` | Original runner | Handoff QB or None |
| `P → fumble → fumbleRecovered(A) → tackleInbounds` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → fumbleReturn → tackleInbounds` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → fumbleReturn → tackleOutbounds` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → fumbleReturn → playerOutbounds` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → fumbleReturn → touchdown` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → fumbleReturn → fumble → fumbleRecovered(B) → tackleInbounds` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → fumbleReturn → fumble → fumbleLost(A) → possessionChange → tackleInbounds` | Original runner | Handoff QB or None |
| `P → fumble → fumbleLost(B) → possessionChange → touchback` | Original runner | Handoff QB or None |
| `P → fumble → possessionChange → touchback` | Original runner | Handoff QB or None |
| `snap → kneel` | QB | None |

## Pass

Every Pass starts with `snap → dropback`, including sacks and direct dropback fumbles. Sacks and direct dropback fumbles remain Pass even when no pass is thrown.

`passComplete` records the full gain from the line of scrimmage, including yards after the catch, followed by an explicit ending or fumble. Pass distance and movement after the catch are not separate Events.

A scramble uses `snap → dropback → run` and is classified as Rush, with its endings and fumble branches. There is no artificial handoff to the QB.

A sack uses `snap → dropback → sack → tackleInbounds`. The sack records the loss; the tackle has null Event Yards. For a safety, `safety` follows the tackle and ends the Play.

`passIncomplete` ends the Play with the QB as Main Player and intended receiver as optional Related Player. Event Yards records signed intended depth from the line of scrimmage, including throws into the end zone, or null when unknown. Zero means at the line. Play Yard Gain stays zero. The Rulebook determines turnover on downs.

The ordinary interception sequence is `snap → dropback → interception → possessionChange → interceptionReturn → ending`. The interception records passing-team possession, QB as Main Player, and interceptor as Related Player. The return records intercepting-team possession and interceptor as Main Player. A return is required even for zero yards, including touchbacks.

Interception returns allow ordinary tackle, out-of-bounds, and touchdown endings, and fumbles within the two-fumble limit. Return safeties are excluded. Own-team recovery of a return fumble may record signed movement under the shared rules; opponent recovery retains the playerless tackle and possession change.

Fumbles are allowed directly after `dropback`, `passComplete`, and `sack`, as well as after returns. Scramble fumbles belong to Rush. A sack-fumble branches to `fumble` before the tackle Event.

Named roles are required unless marked optional. None means null. The receiver is the ball carrier on ending and fumble Events after a completion. A normal sack's following tackle repeats the QB and sacker; a sack-fumble branches directly to fumble.

Interception distance is measured in the passing Team's direction. It supports field-position calculation and is not passing yardage credited in statistics. For example, an interception 15 yards downfield followed by a 20-yard return records +15 on interception and +20 on the return.

### Recovery and touchback decisions

An interception touchback uses `snap → dropback → interception → possessionChange → interceptionReturn → touchback`, or the same sequence with `tackleInbounds` between return and touchback. The return records zero yards. The optional tackle uses ordinary tackle participant rules: ball carrier as Main Player, tackler as Related Player. Touchback records the interceptor as Main Player and no Related Player. Both ending Events have null Event Yards. Interception distance in the end zone is measured only to the goal line, ignoring end-zone depth.

First fumbles after dropback, completion, and sack reuse Rush's recovery branches and two-fumble limit, with the shared own-recovery movements. Possession changes are explicit as in Rush. Direct dropback fumbles record Event Yards from −10 through −2 inclusive, measuring loss from the line of scrimmage to the fumble spot. Sack-fumbles keep null fumble distance and count the sack loss once.

Pass also reuses both Rush fumble-touchback branches and their participants: opponent recovery without a return, and an unrecovered fumble through the opponent's end zone. These apply only to the first fumble before a return. Touchbacks after return fumbles are excluded.

A completed pass ending with the receiver tackled in their own end zone uses `snap → dropback → passComplete → tackleInbounds → safety`. The receiver is Main Player on tackle and safety; the tackle identifies the tackler as Related Player. Both ending Events have null Event Yards. Scrambles belong to Rush and retain its safety branch; sacks retain the agreed sack-safety branch.

Pass Play Yard Gain records net field movement in the starting Possession Team's direction, including Rulebook-awarded touchback placement. Event Yards remains relative to each Event's Possession Team. For example, an interception 15 yards downfield returned 20 yards gives -5 Play Yard Gain; a completion for 8 followed by an opponent's 20-yard fumble return gives -12.

### Event participants

Named roles are required unless marked optional. None means null.

| Event | Main Player | Related Player | Event Yards |
| --- | --- | --- | --- |
| `snap` | QB | Center | Null |
| `dropback` | QB | None | Null |
| `passComplete` | QB | Receiver | Full completion gain |
| `passIncomplete` | QB | Intended receiver, optional | Signed intended depth or null |
| `sack` | QB | Sacker | Signed sack loss |
| `interception` | QB | Interceptor | Signed distance to interception, capped at goal line |
| `possessionChange` | None | Player gaining possession; None for unrecovered touchback | Null |
| `interceptionReturn` | Interceptor | None | Signed return distance; zero for touchback |
| `fumble` | Fumbling Player | Opponent forcing it, optional | −10 through −2 after direct dropback; null otherwise |
| `fumbleRecovered` | None | Recovering Player | Signed recovery movement |
| `fumbleLost` | None | Recovering Player | Null |
| `fumbleReturn` | Returner | None | Signed return distance |
| `tackleInbounds`, ordinary or before interception touchback | Ball carrier | Tackler | Null |
| `tackleInbounds`, after recovery that ends action | None | None | Null |
| `tackleOutbounds` | Ball carrier | Opponent forcing them out | Null |
| `playerOutbounds` | Ball carrier | None | Null |
| `touchdown` | Scorer | None | Null |
| `safety` | Ball carrier | None | Null |
| `touchback`, recovered fumble or interception | Recovering Player or interceptor | None | Null |
| `touchback`, unrecovered fumble | None | None | Null |

### Branch participants

The following prefixes abbreviate full Event sequences. A starts with possession and B is its opponent.

- C is `snap → dropback → passComplete`; Play Related Player is the receiver.
- K is `snap → dropback → sack`; Play Related Player is the sacker.
- D is `snap → dropback`; Play Related Player is None.
- I is `snap → dropback → interception → possessionChange → interceptionReturn`; Play Related Player is the interceptor.
- F is any of C, K, or D. Q means the Play Related Player specified by that prefix.

Each row represents every expansion of its specified prefix, retaining the original QB and Related Player throughout. Base recovery-ending tackles are playerless; own-recovery expansions permit named endings. Recovery annotations identify the recovering Team. Each branch ends on its last listed Event.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `C → tackleInbounds` | QB | Receiver |
| `C → tackleOutbounds` | QB | Receiver |
| `C → playerOutbounds` | QB | Receiver |
| `C → touchdown` | QB | Receiver |
| `C → tackleInbounds → safety` | QB | Receiver |
| `K → tackleInbounds` | QB | Sacker |
| `K → tackleInbounds → safety` | QB | Sacker |
| `D → passIncomplete` | QB | Intended receiver, optional |
| `I → tackleInbounds` | QB | Interceptor |
| `I → tackleOutbounds` | QB | Interceptor |
| `I → playerOutbounds` | QB | Interceptor |
| `I → touchdown` | QB | Interceptor |
| `I → touchback` | QB | Interceptor |
| `I → tackleInbounds → touchback` | QB | Interceptor |
| `I → fumble → fumbleRecovered(B) → tackleInbounds` | QB | Interceptor |
| `I → fumble → fumbleLost(A) → possessionChange → tackleInbounds` | QB | Interceptor |
| `F → fumble → fumbleRecovered(A) → tackleInbounds` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → fumbleReturn → tackleInbounds` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → fumbleReturn → tackleOutbounds` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → fumbleReturn → playerOutbounds` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → fumbleReturn → touchdown` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → fumbleReturn → fumble → fumbleRecovered(B) → tackleInbounds` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → fumbleReturn → fumble → fumbleLost(A) → possessionChange → tackleInbounds` | QB | Q |
| `F → fumble → fumbleLost(B) → possessionChange → touchback` | QB | Q |
| `F → fumble → possessionChange → touchback` | QB | Q |

## Punt

An ordinary Punt begins `snap → punt`, without a `puntTeam` setup Event.

A normal returned punt uses `snap → punt → possessionChange → puntReturn → ending`. The Play starts with the punting Team's possession. Possession change retains the punting Team and identifies the receiver as Related Player; subsequent Events use receiving-team possession. A return Event is required even for zero yards, followed by an explicit ending.

No-return outcomes are distinct Events: `fairCatch`, `touchback`, `puntOutbounds`, and `puntDowned`. Punt downed means the kicking Team downs the punt without a return. Each follows `snap → punt → possessionChange`. The final outcome records receiving-team possession. On possession change, Related Player is the fair catcher when present, otherwise null.

Blocked punts begin `snap → punt → puntBlocked`. Recovery and out-of-bounds branches are listed below.

Punt returns use ordinary `tackleInbounds`, `tackleOutbounds`, `playerOutbounds`, and `touchdown` endings with their existing participant rules. A return can fumble. Own-team recovery uses the shared recovery-movement rules; opponent recovery retains possession change and a playerless `tackleInbounds`. Punt-return safeties and touchbacks caused by return fumbles are excluded.

### Blocked-punt recovery

`puntRecovered` identifies recovery by the kicking Team; `puntLost` identifies recovery by the receiving Team. Both retain pre-Event possession, no Main Player, and the recovering Player as Related Player.

Kicking-Team recovery is followed immediately by a playerless `tackleInbounds`, with no advance. Receiving-Team recovery is followed by `possessionChange → puntReturn`, including a zero-yard return. `punt.eventYards` records movement from the line of scrimmage to recovery or the dead-ball spot in the kicking Team's direction. A recovery seven yards behind the line records -7 on punt, representing seven yards of field-position gain for the receiving Team before any return. Block and kick-recovery Events have null Event Yards; the return records subsequent movement separately.

An unrecovered blocked punt going out of bounds uses `snap → punt → puntBlocked → puntOutbounds → possessionChange`. The possession change is automatic in this modeled branch. Both Players on possession change are null because there is no recovering Player. As elsewhere, possession change records the old Possession Team. There is no unrecovered, dead-inbounds blocked-punt branch; `puntDowned` retains its ordinary meaning and requires the kicking-team Player who downs it.

Punt Play Yard Gain is null, as for Kickoff. Event distances are still recorded.

An ordinary unblocked punt records signed distance from the line of scrimmage to reception, downing, or out-of-bounds position in the kicking Team's direction. Punt return records subsequent movement separately. On a touchback, punt distance is measured only to the receiving Team's goal line, ignoring end-zone depth. Touchback Event Yards is null; the Rulebook awards placement.

Kicking-Team recovery of a blocked punt in its own end zone uses `snap → punt → puntBlocked → puntRecovered → tackleInbounds → safety`. The recovery-ending tackle is playerless; safety identifies the recovering Player as Main Player, with no Related Player and null Event Yards.

All blocked-punt branches retain Play Type Punt, including recoveries, returns, and safeties. An actual punt occurred; subsequent outcomes do not change classification.

### Event participants

Named roles are required unless marked optional. None means null. Punt records signed kick movement, return records receiving-team movement, and fumbleRecovered records signed own-recovery movement. Other Events have null Event Yards.

| Event | Main Player | Related Player |
| --- | --- | --- |
| `snap` | Punter | Same-Team OL Player |
| `punt` | Punter | None |
| `puntBlocked` | Punter | Blocker |
| `puntRecovered` | None | Kicking-team recoverer |
| `puntLost` | None | Receiving-team recoverer |
| `possessionChange` | None | Receiver or recoverer when present; otherwise None |
| `puntReturn` | Returner | None |
| `fairCatch` | Receiver | None |
| `touchback` | None | Punter |
| `puntOutbounds` | None | Punter |
| `puntDowned` | None | Player downing the punt |
| `fumble` | Fumbling returner | Opponent forcing it, optional |
| `fumbleRecovered` | None | Recovering Player |
| `fumbleLost` | None | Recovering Player |
| `tackleInbounds`, ordinary | Returner | Tackler |
| `tackleInbounds`, after recovery that ends action | None | None |
| `tackleOutbounds` | Returner | Opponent forcing them out |
| `playerOutbounds` | Returner | None |
| `touchdown` | Scorer | None |
| `safety` after kicking-Team recovery | Recovering Player | None |

Possession change retains pre-Event possession. No-return possession changes have no Players except the fair-catch branch, which records the receiver as Related Player. Recovery names are relative to the immediately preceding fumble; punt recovery names are relative to the kicking Team.

### Branch participants

A is the kicking Team; B is the receiving Team. N is `snap → punt → possessionChange → puntReturn`. BReturn is `snap → punt → puntBlocked → puntLost → possessionChange → puntReturn`. Each combined row represents both prefix expansions. The Related Player is the original returner for N and the blocker for BReturn. All Punt Plays have null Yard Gain and retain their original participant assignments.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `N → tackleInbounds` or `BReturn → tackleInbounds` | Punter | Original returner for N; blocker for BReturn |
| `N → tackleOutbounds` or `BReturn → tackleOutbounds` | Punter | Original returner for N; blocker for BReturn |
| `N → playerOutbounds` or `BReturn → playerOutbounds` | Punter | Original returner for N; blocker for BReturn |
| `N → touchdown` or `BReturn → touchdown` | Punter | Original returner for N; blocker for BReturn |
| `N → fumble → fumbleRecovered(B) → tackleInbounds` or `BReturn → fumble → fumbleRecovered(B) → tackleInbounds` | Punter | Original returner for N; blocker for BReturn |
| `N → fumble → fumbleLost(A) → possessionChange → tackleInbounds` or `BReturn → fumble → fumbleLost(A) → possessionChange → tackleInbounds` | Punter | Original returner for N; blocker for BReturn |
| `snap → punt → possessionChange → fairCatch` | Punter | Receiver |
| `snap → punt → possessionChange → touchback` | Punter | None |
| `snap → punt → possessionChange → puntOutbounds` | Punter | None |
| `snap → punt → possessionChange → puntDowned` | Punter | Player downing the punt |
| `snap → punt → puntBlocked → puntRecovered → tackleInbounds` | Punter | Blocker |
| `snap → punt → puntBlocked → puntRecovered → tackleInbounds → safety` | Punter | Blocker |
| `snap → punt → puntBlocked → puntOutbounds → possessionChange` | Punter | Blocker |

Base recovery-ending tackles are playerless; own-recovery expansions permit named endings. Return safeties, return-fumble touchbacks, and unrecovered dead-inbounds blocked punts are excluded.

## Extra Point

An ordinary Extra Point starts `snap → extraPointKick`, omitting a hold Event for simplicity. Unblocked attempts end with `extraPointGood` or `extraPointMissed`.

Blocked Extra Point kicks end immediately on `extraPointBlocked`. There are no Extra Point recovery or return branches. Fake Extra Point branches are excluded.

Extra Point belongs to the touchdown Drive when that Drive's Team scored. After a transition or defending-Team return touchdown it is a Transition Play. Play Yard Gain and every Event's Event Yards are null. All named participants in the agreed tables are required; None means null. The holder receives the snap but has no separate hold Event.

### Event participants

| Event | Main Player | Related Player |
| --- | --- | --- |
| `snap` | Holder | Same-Team OL Player |
| `extraPointKick` | Kicker | None |
| `extraPointGood` | Kicker | None |
| `extraPointMissed` | Kicker | None |
| `extraPointBlocked` | Kicker | Blocker |

### Branch participants

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `snap → extraPointKick → extraPointGood` | Kicker | None |
| `snap → extraPointKick → extraPointMissed` | Kicker | None |
| `snap → extraPointKick → extraPointBlocked` | Kicker | Blocker |

## Field Goal

Field Goal uses `snap → fieldGoalKick` with separate `fieldGoalGood`, `fieldGoalMissed`, and `fieldGoalBlocked` result Events. There is no hold Event.

Blocked Field Goals allow recovery and return branches. Unblocked missed Field Goals end immediately; missed-kick return branches are excluded. Fake Field Goals are excluded.

`fieldGoalRecovered` identifies recovery by the kicking Team; `fieldGoalLost` identifies recovery by the defending Team. Both retain pre-Event possession, no Main Player, and the recoverer as Related Player.

Kicking-Team recovery is followed by a playerless `tackleInbounds`, with no advance. Defending-Team recovery leads to `possessionChange → fieldGoalReturn`, including a zero-yard return.

An unrecovered blocked kick out of bounds uses `snap → fieldGoalKick → fieldGoalBlocked → fieldGoalOutbounds → possessionChange`. There is no recovering Player on possession change.

Field Goal returns use `tackleInbounds`, `tackleOutbounds`, `playerOutbounds`, or `touchdown`, with existing participant rules. A return may fumble. Own-team recovery uses the shared recovery-movement rules; opponent recovery retains possession change and a playerless `tackleInbounds` ending the action. Return safeties and kicking-Team recovery safeties are excluded.

Field Goal Play Yard Gain records NFL field-goal distance when good, and null when missed or blocked. The [NFL Guide for Statisticians, Field Goals section](https://www.nflgsis.com/gsis/documentation/stadiumguides/guide_for_statisticians.pdf) measures the field goal from the spot of the kick, not the line of scrimmage. For example, with the line at the opponent's 30 and the kick at its 37, a good Field Goal records 47 on the Play, including the 10-yard end zone. Seven yards behind the line is an example, not a required kick-placement rule. Kick-placement generation details remain deferred.

`fieldGoalKick.eventYards` is null for good and unblocked missed kicks. For blocked kicks it records signed movement from the line of scrimmage to recovery or the out-of-bounds spot, in the kicking Team's direction. A recovery seven yards behind the line records -7 on the kick Event and null on the Play and recovery Event. Return Event Yards records subsequent movement separately. `fieldGoalGood.eventYards` is null; successful kick distance is recorded on the Play rather than duplicated as Event movement.

Touchbacks caused by Field Goal return fumbles are excluded. Play Main Player is the kicker throughout; Play Related Player is null for good or unblocked missed kicks, and the blocker for every blocked-kick branch.

### Event participants

Named roles are required unless marked optional. None means null. Event Yards is null except for signed movement on a blocked `fieldGoalKick` and signed return movement on `fieldGoalReturn`.

| Event | Main Player | Related Player |
| --- | --- | --- |
| `snap` | Holder | Same-Team OL Player |
| `fieldGoalKick` | Kicker | None |
| `fieldGoalGood` | Kicker | None |
| `fieldGoalMissed` | Kicker | None |
| `fieldGoalBlocked` | Kicker | Blocker |
| `fieldGoalRecovered` | None | Kicking-team recoverer |
| `fieldGoalLost` | None | Defending-team recoverer |
| `fieldGoalOutbounds` | None | Kicker |
| `possessionChange` | None | Recoverer when present; otherwise None |
| `fieldGoalReturn` | Returner | None |
| `fumble` | Fumbling returner | Opponent forcing it, optional |
| `fumbleRecovered` | None | Recoverer |
| `fumbleLost` | None | Recoverer |
| `tackleInbounds`, ordinary | Returner | Tackler |
| `tackleInbounds`, after recovery that ends action | None | None |
| `tackleOutbounds` | Returner | Opponent forcing them out |
| `playerOutbounds` | Returner | None |
| `touchdown` | Scorer | None |

### Branch participants

A is the kicking Team; B is the defending Team. BR is `snap → fieldGoalKick → fieldGoalBlocked → fieldGoalLost → possessionChange → fieldGoalReturn`. Each branch ends on its last listed Event. Base recovery-ending tackles are playerless; own-recovery expansions permit named endings.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `snap → fieldGoalKick → fieldGoalGood` | Kicker | None |
| `snap → fieldGoalKick → fieldGoalMissed` | Kicker | None |
| `snap → fieldGoalKick → fieldGoalBlocked → fieldGoalRecovered → tackleInbounds` | Kicker | Blocker |
| `snap → fieldGoalKick → fieldGoalBlocked → fieldGoalOutbounds → possessionChange` | Kicker | Blocker |
| `BR → tackleInbounds` | Kicker | Blocker |
| `BR → tackleOutbounds` | Kicker | Blocker |
| `BR → playerOutbounds` | Kicker | Blocker |
| `BR → touchdown` | Kicker | Blocker |
| `BR → fumble → fumbleRecovered(B) → tackleInbounds` | Kicker | Blocker |
| `BR → fumble → fumbleLost(A) → possessionChange → tackleInbounds` | Kicker | Blocker |

## Two Point Conversion

Plays retain Type Two Point Conversion whether the action is a run, pass, scramble, sack, or turnover. The conversion context determines classification.

Reuse Rush and Pass openings without a separate `twoPointConversion` setup Event. Examples include `snap → handoff → run`, `snap → run`, and `snap → dropback → passComplete`.

Offensive success ends with `twoPointConversionGood` instead of touchdown. It identifies the scorer as Main Player, has no Related Player, and has null Event Yards. The Rulebook awards two points.

Defensive returns and safety branches are excluded. Unsuccessful attempts append `twoPointConversionFailed` after the action-ending Event, such as a tackle or incomplete pass. Failure is the final Event, has no associated Players, and has null Event Yards.

An interception uses `snap → dropback → interception → twoPointConversionFailed`. No possession-change Event is recorded.

An offensive own-team recovery may record signed movement under the shared rules, including after a second fumble. Success ends with `fumbleRecovered → twoPointConversionGood`, with the recoverer as scorer and no touchdown Event. Stopped endings append `twoPointConversionFailed`. Zero movement may retain a playerless tackle before failure. Opponent recovery still uses `fumble → fumbleLost → tackleInbounds → twoPointConversionFailed` without a return. No possession-change Event is recorded. Recovery Events retain pre-Event possession and record the recoverer as Related Player.

Two Point Conversion belongs to the touchdown Drive when that Drive's Team scored. After a transition or defending-Team return touchdown it is a Transition Play. Play Yard Gain is null on success and failure. Movement Events retain their ordinary signed distances on run, completion, sack, and interception. Incompletion records signed intended depth or null and never contributes to movement. Own-recovery Event Yards is signed movement. Setup, opponent-recovery, ending, and conversion-result Events have null Event Yards. Direct dropback fumbles record a loss from −10 through −2 as in Pass.

Every conversion fumble requires recovery. Unrecovered fumbles out of bounds or through an end zone are excluded.

### Event participants

Named roles are required unless marked optional. None means null.

| Event | Main Player | Related Player |
| --- | --- | --- |
| `snap` | QB | Center |
| `dropback` | QB | None |
| `handoff` | Runner | QB |
| `run` | Ball carrier | None |
| `passComplete` | QB | Receiver |
| `passIncomplete` | QB | Intended receiver, optional |
| `sack` | QB | Sacker |
| `interception` | QB | Interceptor |
| `fumble` | Fumbling Player | Opponent forcing it, optional |
| `fumbleRecovered` | None | Recoverer |
| `fumbleLost` | None | Recoverer |
| `tackleInbounds`, ordinary | Ball carrier | Tackler |
| `tackleInbounds`, after recovery | None | None |
| `tackleOutbounds` | Ball carrier | Opponent forcing them out |
| `playerOutbounds` | Ball carrier | None |
| `twoPointConversionGood` | Scorer | None |
| `twoPointConversionFailed` | None | None |

### Branch participants

The prefixes below abbreviate complete openings. Each preserves its Play participant assignments through fumbles. H means `snap → handoff → run`; K means `snap → run`; R means `snap → dropback → run`; C means `snap → dropback → passComplete`; S means `snap → dropback → sack`; D means `snap → dropback`. F can be any of H, K, R, C, S, or D.

For F, M is the original runner for H and QB otherwise. Q is the handoff QB for H, receiver for C, sacker for S, and None otherwise. Thus the two fumble rows below each represent all six opening expansions. The rows show zero-movement playerless recovery endings; shared own-recovery expansions also permit signed movement, named endings, another fumble, and success.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `H → twoPointConversionGood` | Runner | QB |
| `K → twoPointConversionGood` | QB | None |
| `R → twoPointConversionGood` | QB | None |
| `C → twoPointConversionGood` | QB | Receiver |
| `H → tackleInbounds → twoPointConversionFailed` | Runner | QB |
| `H → tackleOutbounds → twoPointConversionFailed` | Runner | QB |
| `H → playerOutbounds → twoPointConversionFailed` | Runner | QB |
| `K → tackleInbounds → twoPointConversionFailed` | QB | None |
| `K → tackleOutbounds → twoPointConversionFailed` | QB | None |
| `K → playerOutbounds → twoPointConversionFailed` | QB | None |
| `R → tackleInbounds → twoPointConversionFailed` | QB | None |
| `R → tackleOutbounds → twoPointConversionFailed` | QB | None |
| `R → playerOutbounds → twoPointConversionFailed` | QB | None |
| `C → tackleInbounds → twoPointConversionFailed` | QB | Receiver |
| `C → tackleOutbounds → twoPointConversionFailed` | QB | Receiver |
| `C → playerOutbounds → twoPointConversionFailed` | QB | Receiver |
| `S → tackleInbounds → twoPointConversionFailed` | QB | Sacker |
| `D → passIncomplete → twoPointConversionFailed` | QB | Intended receiver, optional |
| `D → interception → twoPointConversionFailed` | QB | Interceptor |
| `F → fumble → fumbleRecovered → tackleInbounds → twoPointConversionFailed` | M | Q |
| `F → fumble → fumbleLost → tackleInbounds → twoPointConversionFailed` | M | Q |

## Onside Kick

Onside Kick is an eighth Play Type, separate from Kickoff because its nature and rules differ. It begins with kicking-team possession and `onsideKick` as its first Event, with no Snap. Ordinary Kickoff retains receiving-team initial possession; these Play Types need not use the same starting convention.

Onside kick returns are included as `onsideKickReturn`. Fumbles and safeties are excluded. Return endings are `tackleInbounds`, `tackleOutbounds`, `playerOutbounds`, and `touchdown`, with their existing participant rules. Play Yard Gain is null; kick and return distances belong on Events.

`onsideKickSuccessful` means the kicking Team recovers the ball; `onsideKickFailed` means the receiving Team recovers it.

The successful sequence is `onsideKick → onsideKickSuccessful → tackleInbounds`, with a playerless tackle and no possession-change Event. The failed sequence is `onsideKick → onsideKickFailed → possessionChange → onsideKickReturn → ending`.

Kick distance to recovery and subsequent return distance are recorded separately, in each Event's Possession Team's direction. A kick traveling 12 yards toward the receiving Team's goal records +12 on `onsideKick`; a receiving-team return of five yards records +5 on `onsideKickReturn` after possession changes. Recovery, possession-change, and ending Events have null Event Yards.

Every modeled Onside Kick requires recovery by one Team, limiting scope to the defined success and failure branches. Play Main Player is the kicker. Play Related Player is the recoverer, except it is null when the kicker recovers, preserving distinct Players.

Onside Kick belongs to no Drive, as a Transition Play. On success, the next scrimmage Play starts a kicking-Team Drive; on failure, it starts a receiving-Team Drive.

### Event participants

Named roles are required; None means null. Only `onsideKick` and `onsideKickReturn` record signed movement; all other Events have null Event Yards. Possession change identifies the receiving-team recoverer, since it occurs on the failed branch.

| Event | Main Player | Related Player |
| --- | --- | --- |
| `onsideKick` | None | Kicker |
| `onsideKickSuccessful` | None | Kicking-team recoverer |
| `onsideKickFailed` | None | Receiving-team recoverer |
| `possessionChange` | None | Receiving-team recoverer |
| `onsideKickReturn` | Receiving-team recoverer | None |
| `tackleInbounds`, ordinary return ending | Returner | Tackler |
| `tackleInbounds`, successful recovery ending | None | None |
| `tackleOutbounds` | Returner | Opponent forcing them out |
| `playerOutbounds` | Returner | None |
| `touchdown` | Scorer | None |

### Branch participants

F means `onsideKick → onsideKickFailed → possessionChange → onsideKickReturn`. Onside Kick Play Yard Gain and both Drive grouping fields are null in every branch.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `onsideKick → onsideKickSuccessful → tackleInbounds` | Kicker | Recoverer, or None if kicker recovers |
| `F → tackleInbounds` | Kicker | Receiving-team recoverer |
| `F → tackleOutbounds` | Kicker | Receiving-team recoverer |
| `F → playerOutbounds` | Kicker | Receiving-team recoverer |
| `F → touchdown` | Kicker | Receiving-team recoverer |

All five Onside Kick branches are confirmed. Conversions after Onside Kick return touchdowns are Transition Plays.

## Implementation boundary

The eight Play Types, their tables, and the Drive grouping rules are confirmed. The model parsers, SQL, row mapping, completed-batch validation, and stored-database audit implement this contract.

The catalogue uses `rush` with kneel as a branch and includes `onsideKick`. Transition grouping is paired null; the [logical model](./LOGICAL-DATA-MODEL.md) contains the current representations. Completed validation accepts supplied situational facts for touchback awards and actual Field Goal distance; stored auditing reconstructs field-position context from Game States. Random generation, probabilities, and Play Sheet selection details remain deferred.

## Appendix: Revision history

| Version | Date | Summary of changes |
| --- | --- | --- |
| 0.61 | 2026/12/01 | Allow signed movement after own-team fumble recovery while preserving ending and goal-line rules. |
| 0.60 | 2026/12/01 | Accept K or P kicking specialists and require untimed Conversions, including at 0:00. |
| 0.59 | 2026/12/01 | Separate Event Yards and add incomplete depth, Tackle Assist, kneel losses, and own-recovery advances across Play Types. |
| 0.58 | 2026/11/30 | Allow any same-Team OL Player to snap Punt, Extra Point, and Field Goal Plays regardless of Player Unit. |
| 0.57 | 2026/11/30 | Implement the confirmed record contract and synchronize parsers, schema, validation, fixtures, and examples. |
| 0.56 | 2026/11/30 | Confirm Onside Kick and defensive-score conversion grouping; reconcile final tables and shared rules and remove superseded interview text. |
| 0.55 | 2026/11/30 | Place conversions after transition touchdowns outside Drives and present final Onside Kick tables. |
| 0.54 | 2026/11/30 | Adopt Kickoff and Onside Kick as Transition Plays outside Drives, with paired null grouping fields. |
| 0.53 | 2026/11/30 | Define Onside Kick Play participants and recovery-only scope; retain Drive assignment as an open decision. |
| 0.52 | 2026/11/30 | Set kicking-team initial possession for Onside Kick, independently of Kickoff, and reconcile kick-distance direction. |
| 0.51 | 2026/11/30 | Record revised onside success and failure sequences and reopen initial possession and its distance implications. |
| 0.50 | 2026/11/30 | Name successful and failed onside-kick recoveries, reuse return endings, exclude safeties, and set Play Yard Gain to null. |
| 0.49 | 2026/11/30 | Confirm Two Point Conversion and add separate Onside Kick Play Type with receiving-team initial possession and fumble-free returns. |
| 0.48 | 2026/11/30 | Reopen Kickoff scope to model onside kicks before final domain reconciliation. |
| 0.47 | 2026/11/30 | Define conversion Yard Gain and required recoveries, and present final Event and branch participant tables. |
| 0.46 | 2026/11/30 | Define explicit conversion failure and turnover endings without possession-change Events; exclude safeties. |
| 0.45 | 2026/11/30 | Define conversion classification and openings, explicit offensive success, and exclusion of defensive returns. |
| 0.44 | 2026/11/30 | Confirm Field Goal and open Two Point Conversion modeling. |
| 0.43 | 2026/11/30 | Define blocked Field Goal Event distance and illustrate successful Play kick distance separately from field movement. |
| 0.42 | 2026/11/30 | Record successful Field Goal distance on the Play, null on misses and blocks, exclude return-fumble touchbacks, and define Play participants. |
| 0.41 | 2026/11/30 | Define Field Goal return endings and fumbles, and exclude both return and kicking-Team recovery safeties. |
| 0.40 | 2026/11/30 | Define blocked Field Goal recovery names, recovery follow-up actions, and the out-of-bounds possession-change branch. |
| 0.39 | 2026/11/30 | Define Field Goal kick structure, include blocked-kick recoveries, and exclude unblocked-miss returns and fakes. |
| 0.38 | 2026/11/30 | Record agreed Extra Point participant tables and null Yard Gain, and open Field Goal modeling. |
| 0.37 | 2026/11/30 | End blocked Extra Points immediately, excluding all recovery and return branches. |
| 0.36 | 2026/11/30 | Define Extra Point opening without hold, explicit good and missed results, blocked attempts, and exclusion of fakes. |
| 0.35 | 2026/11/30 | Confirm Punt and open Extra Point modeling. |
| 0.34 | 2026/11/30 | Define touchback kick distance, retain Punt classification through blocks, and record complete Punt participant tables for confirmation. |
| 0.33 | 2026/11/30 | Set Punt Play Yard Gain to null, require possession change after blocked punt out of bounds, and define ordinary punt distance and recovery safety. |
| 0.32 | 2026/11/30 | Assign blocked-punt distance to punt, reuse out-of-bounds outcome, exclude unrecovered dead-inbounds blocks, and omit Punt Play Yard Gain. |
| 0.31 | 2026/11/30 | Define blocked-punt recovery names and follow-up actions; require pre-recovery distance and reopen unrecovered blocked punts. |
| 0.30 | 2026/11/30 | Define Punt block sequence, no-return possession and participants, and return endings and fumble scope. |
| 0.29 | 2026/11/30 | Define ordinary Punt opening and return, distinguish four no-return outcomes, and include blocked punts. |
| 0.28 | 2026/11/30 | Confirm revised Rush and Pass models and open Punt modeling. |
| 0.27 | 2026/11/30 | Move scramble branches to Rush, retain sacks and direct dropback fumbles as Pass, and preserve original-action classification through returns. |
| 0.26 | 2026/11/30 | Preserve pre-Event possession and Related Player recovery references; apply the split recovery names to Rush and Pass tables. |
| 0.25 | 2026/11/30 | Record the actual-action classification and recovery Event revision, reopening affected tables and possession semantics. |
| 0.24 | 2026/11/30 | Define net Pass Play Yard Gain and present the complete Pass Event and branch tables for confirmation. |
| 0.23 | 2026/11/30 | Define interception-touchback fields and distance, reuse fumble touchbacks, and include completion safeties. |
| 0.22 | 2026/11/30 | Require a zero-yard return on interception touchbacks, reuse fumble recovery rules, and define Pass Play participants. |
| 0.21 | 2026/11/30 | Define completion, sack, and dropback participants and interception distance. |
| 0.20 | 2026/11/30 | Add incompletions, interceptions and returns, and Pass fumble locations. |
| 0.19 | 2026/11/30 | Define Pass openings, completed-pass movement, scrambles, and sack and safety sequences. |
| 0.18 | 2026/11/30 | Record final Rush confirmation and open Pass modeling. |
| 0.17 | 2026/11/30 | Define touchback Play Yard Gain and record the complete Rush Event and branch tables for confirmation. |
| 0.16 | 2026/11/30 | Retain Rush classification, define net Play Yard Gain relative to starting possession, and simplify kneel Yard Gain to zero. |
| 0.15 | 2026/11/30 | Restrict fumble placement and record the net fumble-return example pending classification and distance decisions. |
| 0.14 | 2026/11/29 | Limit touchbacks to the original fumble, end either second-fumble recovery with a playerless tackle, and define Rush Play participants. |
| 0.13 | 2026/11/29 | Define both touchback sequences and participants, and exclude other unrecovered Rush fumbles. |
| 0.12 | 2026/11/29 | Confirm direct touchdown endings, safety participants, and recovered and unrecovered fumble touchbacks. |
| 0.11 | 2026/11/29 | Place safety after an inbounds tackle, exclude return and kneel safeties, and include loose-ball touchbacks. |
| 0.10 | 2026/11/29 | Require a return after opponent recovery, confirm return endings and setup distances, and include Rush safeties. |
| 0.9 | 2026/11/29 | Require a playerless tackle after starting-Team recovery, define possession-change fields, and omit loose-ball distance. |
| 0.8 | 2026/11/29 | Define Rush opening and loose-ball participants; reserve fumble returns for recovery by the Team that did not start with possession. |
| 0.7 | 2026/11/29 | Define Rush openings and ordinary endings, cap fumbles at two, and assign turnover-on-downs judgment to the Rulebook. |
| 0.6 | 2026/11/29 | Confirm Kickoff scope and required participants; require Event and branch participant tables for every Play Type. |
| 0.5 | 2026/11/29 | Exclude Kickoff safeties and define Event and Play participant and Yard Gain conventions. |
| 0.4 | 2026/11/29 | Define implicit reception, signed kick distance, touchdown with null Yard Gain, and fair catch. |
| 0.3 | 2026/11/29 | Exclude Kickoff fumbles, define three ending Events and return segments, and omit a separate muff Event. |
| 0.2 | 2026/11/29 | Add basic receiving branches and explicit endings; include loose-ball branches and reopen recovery restrictions. |
| 0.1 | 2026/11/29 | Record agreed modeling scope, Kickoff restrictions, and Rush terminology. |
