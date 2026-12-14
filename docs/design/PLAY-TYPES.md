# Play Types

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.81        | Draft  | 2026/12/14   |

This design follows the [glossary](../../GLOSSARY.md), [conceptual model](./CONCEPTUAL-MODEL.md), and [data-first approach](./01-A-data-first-approach-to-domain-modeling.md). It defines the confirmed Event sequences, participant assignments, Yard Gain conventions, and Drive grouping for each Play Type. Generation algorithms and probabilities remain deferred.

## Scope

The Play Types are Kickoff, Rush, Pass, Punt, Extra Point, Field Goal, Two Point Conversion, Onside Kick, Interception, Fumble, Penalty, and Clock.

The sequences define stored actions and outcomes, including penalties and split turnover continuations. See the [Rulebook design](./RULEBOOK.md) for adjudication. Generation remains deferred. The [penalties specification](../../.scratch/done/penalties/spec.md) records the accepted scope.

`tmp/week-1-play-progressions.md` provides examples and inspiration. Its progressions are incomplete, and its Event names and shapes do not prescribe Clash's model.

Each Play Type has Event and base-branch Play participant tables, supplemented by the shared optional assist and own-recovery expansions.

## Shared rules

For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, the kicking Player may have Detailed Position K or P, without injury or roster-shortage conditions. Both retain Player Position K and Player Unit kicking. Kicker and punter in participant tables describe the action performed. Punt still requires the kicking Player to receive the snap; Field Goal and Extra Point retain their holder and same-Team OL snapper rules.

### Conversion Clock

Every Conversion is untimed and records zero game-clock seconds. With positive time remaining, its Initial Game State and after-Play Clock status are stopped, preserving the same time. At zero, both are expired. An expired Clock has no time remaining but may still permit a required Conversion.

A zero-clock Conversion immediately follows its Team's touchdown that consumed the Period's remaining time. It remains in the touchdown's Period, including OT, before the Rulebook advances the Period or completes the Game. A Conversion cannot be deferred into the next Period. After an expiring touchdown, a required Conversion precedes Period closure. The Clock Play may close the Game immediately when the final Conversion is omitted. An instantaneous Period-closing Clock Play also may start at zero. Other Plays require positive initial Clock time.

The Rulebook decides whether the Game ends after the touchdown or a Conversion is required. It omits a final Conversion whenever the Conversion cannot affect the outcome, including an already-determined win or a deficit of at least three. Record validation does not infer complete overtime outcomes from scores alone. A Game has at most one OT Period: once OT starts, subsequent Game States remain in OT and its Clock cannot reset. A final OT Game State may retain positive Clock time with stopped status, matching the last Play’s ending Clock. Other Periods retain zero/expired final Clocks.

For Rush, Pass, and Two Point Conversion snaps, the Center is any same-Team Player with Position OL; the Play Sheet prefers a healthy C and uses another lineman only when none is left ([ADR-0010](../adr/0010-any-lineman-may-snap.md)). For Punt, Extra Point, and Field Goal snaps, any Player with Position OL may snap: LT, LG, C, RG, RT, or LS. The snapper must belong to the kicking Team, but may belong to either the offense or kicking/punting Player Unit. This eligibility does not change the Player’s Detailed Position or Player Unit. The snapper remains the Related Player; the punter or holder remains the Main Player on the snap.

The Play Sheet selects the starting action. The recorded type changes to Interception or Fumble for an effective interception or lost fumble, retaining the opening Events. A QB scramble is Rush; sacks and own-recovered dropback fumbles remain Pass. A returner losing a later fumble starts a separate Fumble Play at the fumble Event. Two Point Conversion retains its scoring context, records an interception as a failed attempt, and excludes fumbles.

Every Event records possession immediately before that Event. Main Player belongs to that Possession Team. Related Player can belong to either participating Team; when both Players are present, they are distinct. Named roles in the tables are required unless marked optional. None means an explicitly null reference.

`fumbleRecovered` means the Team that committed the immediately preceding fumble recovers it; `fumbleLost` means its opponent recovers it. Recovery and `possessionChange` Events have no Main Player and record the gaining Player as Related Player. Subsequent Events use the changed possession. When possession is awarded without a recovering Player, both Player references on possession change are null. Two Point Conversion explicitly omits possession-change Events on turnovers.

Use fumble Events rather than a separate muff Event. Each Play Type defines whether fumbles, recoveries, and returns are allowed. Playerless `tackleInbounds` Events mark specified recoveries that end the action without subsequent movement. Other tackle Events require the ball carrier and opponent. An action-ending Event can be followed by a scoring or conversion-result Event; only the final listed Event has the Play End marker. The first listed Event has the Play Start marker.

The Rulebook determines turnover on downs from the completed Play and Initial Game State; there is no `turnoverOnDowns` Event. It interprets scoring Events rather than adding Events to a completed Play.


### Optional Tackle Assist

Every named `tackleInbounds` or `playerOutbounds` in any branch may be immediately preceded by one `tackleAssist`. This includes sacks, returns, tackles before safety or touchback, and conversions. The assist repeats the tackle's Main Player and Possession Team, names a different opposing tackler as Related Player, and has null Event Yards. It is neither Play Start nor Play End. Playerless tackles cannot have assists. This intentionally limits representation to two tacklers; branch tables below omit the optional insertion.

`playerOutbounds` ends an action with the carrier out of bounds. Its Related Player is the opponent who forced the exit and receives tackle credit, as NFL scorers credit a push out of bounds; it is None when the carrier stepped out with no defender responsible. Safeties and sacks still require `tackleInbounds`.

### Own-team recovery movement

Every `fumbleRecovered` in Rush, Pass, Punt, and Field Goal records required signed whole-number Event Yards. It measures the recovering Player's movement after securing the ball, relative to the recovery spot. Positive means forward, negative means backward, and zero means no movement; null is invalid. Own-team refers to the Team that committed the immediately preceding fumble, including a defending Team during a return. The Event retains no Main Player and names the recoverer as Related Player. Separate loose-ball travel remains omitted.

Nonzero recovery movement uses a named `tackleInbounds` or `playerOutbounds` ending. Only forward recovery movement may end directly in a scoring outcome; backward movement cannot score directly. Endings use the recoverer as carrier, and tackles name an opposing tackler and may have an assist. Playerless `tackleInbounds` is permitted only for exactly zero movement; named zero-movement endings remain valid. Safeties after own recovery remain excluded: with field-position context, reject movement reaching or crossing the recovering Team's own goal line. Keep the opposing goal-line bound, requiring a scoring outcome when that line is reached. Two Point Conversion has no fumbles, so these rules never apply to it.

An own recoverer may fumble again, including after backward movement, with at most two fumbles per Play. Recovery of a second own-team fumble may record signed movement but cannot lead to a third fumble. Effective lost-fumble branches use Fumble Play classification and split later lost return fumbles into continuation Plays. Expand each existing `fumbleRecovered → tackleInbounds` suffix using these rules, retaining the original Play participant assignments. This shared expansion and the optional assist rule supplement the base branch tables below. They also apply recursively to the second permitted fumble.

Rush, Pass, Interception, and Fumble include this signed movement in net Play Yard Gain in the starting Team's direction. Offensive teammate recovery movement earns separate return yards after loss adjustments; opponent recovery movement belongs to returns. The [Metric Reference](METRIC-REFERENCE.md) owns metric credit, replacing the earlier blanket recovery-as-rushing convention. Other Play Types keep their existing Play Yard Gain rules. The Rulebook determines resulting Game State; no cross-record field-position equality is required, because penalties may affect awarded position.

### Injury

Any branch of a Play with a snap or a kick may end with one `injury` Event after its last listed Event; it does not change the branch. Kneels, Clock Plays, and Plays stopped by a foul before the snap record none. When the action splits into several Plays, the injury ends the last Play of the action, never a Clock Play or a separate enforcement Penalty Play. The injury is the Play End; the Event before it is not.

The injured Player is the Main Player when his Team is the Event's Possession Team, else the Related Player with his Team and no Main Player. Event Details holds the injury type, Event Yards is null, and the Event is always recorded, even when a foul cancels the action. The Rulebook ignores `injury` Events, and so do sequence validation and statistics. The injury types are listed in [`src/injuries.ts`](../../src/injuries.ts).

### Drive grouping

Kickoff and Onside Kick are Transition Plays outside all Drives. Their `driveNumber` and `playOrder` are null together. Global Play numbering includes transitions; Drive numbering skips them. Continuation Fumble Plays, and Penalty Plays enforcing after a turnover or a free kick, also have paired null Drive fields. The next offensive series starts a new Drive assigned to the Team with possession. A separate tack-on Penalty without turnover stays in the existing Drive and advances Play order; order counts rows, not snaps.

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
| Interception | Net recorded field movement in starting Team's direction; awarded position on touchback |
| Fumble | Net recorded field movement in starting Team's direction; awarded position on touchback |
| Penalty | Actual enforced yards; zero for offsetting |

Interception and Fumble use the Rulebook's awarded position for touchback Play Yard Gain. Event distances remain separate statistical or movement components; an 8-yard run followed by an opponent's 20-yard return is a Fumble Play with -12 Yard Gain.

## Kickoff

Kickoff returners may lose fumbles into separate continuation Fumble Plays. Own-Team recoveries retain the Kickoff classification. Kickoff safeties remain excluded; possession changes caused by lost return fumbles belong to the following Fumble Play. Onside Kick is a separate Play Type with different rules, defined below.

New Kickoffs insert `kickFirstTouch` immediately after `kickoff` in every branch. Historical records can omit it. See the [Rulebook design](./RULEBOOK.md) for the touchback awards.

The basic receiving branches are `kickoff` followed by `touchback`, or `kickoff` followed by `kickoffReturn`. A return can gain zero yards. A bare `kickoff` is incomplete. Kickoff has no Snap. The receiving Team has possession from the Initial Game State.

Return endings are explicit Events rather than details hidden in `kickoffReturn`. Touchdowns also use an explicit Event rather than the source's `td` flag.

`kickoffReturn` implies that the receiver secured the kick. No separate catch Event is required. Its Main Player is the returner.

`kickoff.eventYards` records signed kick travel in the receiving Team's direction of attack. Travel toward the receiving Team's own goal line is negative. Return Event Yards is positive toward its opposing goal line.

`touchdown` ends the Play and records the scorer as Main Player. Its Event Yards is null because the preceding movement Event accounts for the distance.

`fairCatch` ends a no-return branch and records the receiver as Main Player. The Rulebook determines the resulting field position.

### Event participants

All Events within the Kickoff row retain receiving-team possession; an effective lost return fumble starts the separate Fumble row. Named participant roles below are required; None means an explicitly null reference.

| Event | Main Player | Related Player | Event Yards |
| --- | --- | --- | --- |
| `kickoff` | None | Kicker | Signed kick travel |
| `kickFirstTouch` | None | None | Null |
| `touchback` | None | Kicker | Null |
| `fairCatch` | Receiver | None | Null |
| `kickoffReturn` | Returner | None | Signed return distance |
| `tackleInbounds` | Returner | Tackler | Null |
| `playerOutbounds` | Returner | Opponent forcing them out, or None | Null |
| `touchdown` | Scorer | None | Null |

The Play records the returner or fair catcher as Main Player when present, the kicker as Related Player, and null Yard Gain. A touchback Play has no Main Player. Event distances do not imply a summed Play Yard Gain.

### Branch participants

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `kickoff → touchback` | None | Kicker |
| `kickoff → fairCatch` | Receiver | Kicker |
| `kickoff → kickoffReturn → tackleInbounds` | Returner | Kicker |
| `kickoff → kickoffReturn → playerOutbounds` | Returner | Kicker |
| `kickoff → kickoffReturn → touchdown` | Returner, who is the scorer | Kicker |

## Rush

Rush includes handoff runs, QB keepers, scrambles, and kneels.

Allowed openings are `snap → handoff → run`, `snap → run` for a QB keeper, `snap → dropback → run` for a QB scramble, and `snap → kneel`. Kneel ends the Play.

An ordinary run ends with `tackleInbounds`, `playerOutbounds`, or `touchdown`. The run records movement and the ending Event has null Event Yards. A fumble branches before an ending Event.

Own-Team recovery retains Rush and uses the shared recovery-movement rules, including named endings or a playerless tackle for zero movement. At most two fumbles may occur within a stored Play. An effective opponent recovery reclassifies the action as Fumble; it does not remain a Rush branch.

Recovery Events record possession immediately before recovery. A possession change retains that old Possession Team, and subsequent Events use the new Team. Effective lost fumbles during a return begin a new Fumble Play rather than folding another turnover into the preceding Play.

Rushing-action fumble Events have null Event Yards. Movement comes from `run` and own-recovery movement; separate loose-ball travel is omitted. Opponent return movement and its endings belong to the reclassified Fumble Play or a separate continuation Fumble Play as defined below.

Rush includes safeties after the original run, recorded after `tackleInbounds`: `snap → handoff → run → tackleInbounds → safety`, or the QB-keeper or scramble equivalent. In this branch the tackle is not the final Event; safety ends the Play. Safety records the ball carrier as Main Player, no Related Player, and null Event Yards. Touchdowns retain the direct `run → touchdown` sequence. Safeties after fumble returns and kneels are excluded. Kneel ends the Play without a tackle Event.

Loose-ball touchbacks include an offensive fumble into the opponent's end zone recovered by the opponent without a return, and an offensive fumble through the opponent's end zone and out of bounds without recovery.

Touchback Event Yards is null. The recovered branch has no return or tackle, overriding the usual requirement for a return after opponent recovery. The unrecovered branch has no recovery Event; both Players on its `possessionChange` are null. That Event retains the old Possession Team, and touchback records the newly awarded Team.

All other modeled Rush fumbles require recovery. Unrecovered fumbles out of bounds elsewhere on the field are excluded.

Touchbacks apply only to the original rushing fumble. Touchbacks after a fumble return are excluded.

Own-Team recoveries retain Rush and its participant assignments. An effective lost fumble, including an original offensive-fumble touchback, reclassifies the Play as Fumble, with the fumbler and opponent recoverer as its Players.

Rushing-action fumbles occur after `run` or `fumbleRecovered`, not during `snap`, `handoff`, or `kneel`. Return fumbles use the continuation boundary described under Fumble.

Rush Play Yard Gain records net field movement in the starting Possession Team's direction of attack, consistent with the Play belonging to that Team's Drive. An original 8-yard run followed by an opponent's 20-yard return is a Fumble Play recording -12 on the Play, +8 on `run`, and +20 on `fumbleReturn`. Event distances remain relative to each Event's Possession Team. On a touchback, Play Yard Gain uses the Rulebook's awarded position, although the touchback Event has null Event Yards.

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
| `playerOutbounds` | Ball carrier | Opponent forcing them out, or None | Null |
| `touchdown` | Scorer | None | Null |
| `safety` | Ball carrier | None | Null |
| `touchback`, recovered fumble | Recovering Player | None | Null |
| `touchback`, unrecovered fumble | None | None | Null |

### Branch participants

A starts the Play with possession; B is its opponent. P expands to `snap → handoff → run`, `snap → run`, or `snap → dropback → run`. Named roles are required except the optional fumble forcer. None means null. Recovery annotations identify the recovering Team. Each branch ends on its last listed Event. The base recovery-ending tackles shown here are playerless; shared recovery expansions also permit named endings.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `P → tackleInbounds` | Original runner | Handoff QB or None |
| `P → playerOutbounds` | Original runner | Handoff QB or None |
| `P → touchdown` | Original runner | Handoff QB or None |
| `P → tackleInbounds → safety` | Original runner | Handoff QB or None |
| `P → fumble → fumbleRecovered(A) → tackleInbounds` | Original runner | Handoff QB or None |
| `snap → kneel` | QB | None |

## Pass

Every Pass starts with `snap → dropback`, including sacks and own-recovered direct dropback fumbles. An effective interception or lost fumble changes the recorded type to Interception or Fumble, even when no pass was thrown.

`passComplete` records the full gain from the line of scrimmage, including yards after the catch, followed by an explicit ending or fumble. Pass distance and movement after the catch are not separate Events.

A scramble uses `snap → dropback → run` and is classified as Rush, with its endings and fumble branches. There is no artificial handoff to the QB.

A sack uses `snap → dropback → sack → tackleInbounds`. The sack records the loss; the tackle has null Event Yards. For a safety, `safety` follows the tackle and ends the Play.

`passIncomplete` ends the Play with the QB as Main Player and intended receiver as optional Related Player. Event Yards records signed intended depth from the line of scrimmage, including throws into the end zone, or null when unknown. Zero means at the line. Play Yard Gain stays zero. The Rulebook determines turnover on downs.

An ordinary Interception Play retains the opening pass sequence: `snap → dropback → interception → possessionChange → interceptionReturn → ending`. The interception records passing-team possession, passer as Main Player, and interceptor as Related Player. The return records intercepting-team possession and interceptor as Main Player. A return is required even for zero yards, including touchbacks.

Interception returns allow ordinary tackle, out-of-bounds, and touchdown endings. An own-Team recovery of a return fumble stays in the Interception Play; an effective lost return fumble begins the next Fumble Play. Return safeties remain excluded.

Fumbles are allowed directly after `dropback`, `passComplete`, and `sack`, as well as after returns. Scramble fumbles belong to Rush. A sack-fumble branches to `fumble` before the tackle Event.

Named roles are required unless marked optional. None means null. The receiver is the ball carrier on ending and fumble Events after a completion. A normal sack's following tackle repeats the QB and sacker; a sack-fumble branches directly to fumble.

Interception distance is measured in the passing Team's direction. It supports field-position calculation and is not passing yardage credited in statistics. For example, an interception 15 yards downfield followed by a 20-yard return records +15 on interception and +20 on the return.

### Recovery and touchback decisions

An interception touchback uses `snap → dropback → interception → possessionChange → interceptionReturn → touchback`, or the same sequence with `tackleInbounds` between return and touchback. The return records zero yards. The optional tackle uses ordinary tackle participant rules: ball carrier as Main Player, tackler as Related Player. Touchback records the interceptor as Main Player and no Related Player. Both ending Events have null Event Yards. Interception distance in the end zone is measured only to the goal line, ignoring end-zone depth.

Own-recovered fumbles after dropback, completion, and sack reuse Rush's own-recovery branches and two-fumble limit. Effective lost fumbles use Fumble classification and explicit possession changes. Direct dropback fumbles record Event Yards from −10 through −2 inclusive, measuring loss from the line of scrimmage to the fumble spot. Sack-fumbles keep null fumble distance and count the sack loss once.

An original passing-action fumble recovered by the opponent in the end zone, or unrecovered through that end zone, is a Fumble Play ending in touchback. Touchbacks after return fumbles remain excluded.

A completed pass ending with the receiver tackled in their own end zone uses `snap → dropback → passComplete → tackleInbounds → safety`. The receiver is Main Player on tackle and safety; the tackle identifies the tackler as Related Player. Both ending Events have null Event Yards. Scrambles belong to Rush and retain its safety branch; sacks retain the agreed sack-safety branch.

Pass Play Yard Gain records net field movement in the starting Possession Team's direction, including Rulebook-awarded touchback placement. Event Yards remains relative to each Event's Possession Team. The reclassified Interception records -5 for a pass intercepted 15 yards downfield and returned 20; the reclassified Fumble records -12 for a completion of 8 followed by an opponent return of 20.

### Event participants

Named roles are required unless marked optional. None means null.

| Event | Main Player | Related Player | Event Yards |
| --- | --- | --- | --- |
| `snap` | QB or the passer on an interception | Center | Null |
| `dropback` | QB or the passer on an interception | None | Null |
| `passComplete` | QB | Receiver | Full completion gain |
| `passIncomplete` | QB | Intended receiver, optional | Signed intended depth or null |
| `sack` | QB | Sacker | Signed sack loss |
| `interception` | Passer | Interceptor | Signed distance to interception, capped at goal line |
| `possessionChange` | None | Player gaining possession; None for unrecovered touchback | Null |
| `interceptionReturn` | Interceptor | None | Signed return distance; zero for touchback |
| `fumble` | Fumbling Player | Opponent forcing it, optional | −10 through −2 after direct dropback; null otherwise |
| `fumbleRecovered` | None | Recovering Player | Signed recovery movement |
| `fumbleLost` | None | Recovering Player | Null |
| `fumbleReturn` | Returner | None | Signed return distance |
| `tackleInbounds`, ordinary or before interception touchback | Ball carrier | Tackler | Null |
| `tackleInbounds`, after recovery that ends action | None | None | Null |
| `playerOutbounds` | Ball carrier | Opponent forcing them out, or None | Null |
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
| `C → playerOutbounds` | QB | Receiver |
| `C → touchdown` | QB | Receiver |
| `C → tackleInbounds → safety` | QB | Receiver |
| `K → tackleInbounds` | QB | Sacker |
| `K → tackleInbounds → safety` | QB | Sacker |
| `D → passIncomplete` | QB | Intended receiver, optional |
| `F → fumble → fumbleRecovered(A) → tackleInbounds` | QB | Q |
## Punt

An ordinary Punt begins `snap → punt`, without a `puntTeam` setup Event.

A normal returned punt uses `snap → punt → possessionChange → puntReturn → ending`. The Play starts with the punting Team's possession. Possession change retains the punting Team and identifies the receiver as Related Player; subsequent Events use receiving-team possession. A return Event is required even for zero yards, followed by an explicit ending.

No-return outcomes are distinct Events: `fairCatch`, `touchback`, `puntOutbounds`, and `puntDowned`. Punt downed means the kicking Team downs the punt without a return. Each follows `snap → punt → possessionChange`. The final outcome records receiving-team possession. On possession change, Related Player is the fair catcher when present, otherwise null.

A blocked punt ends the action with `snap → punt → puntBlocked → possessionChange`, as described below.

Punt returns use ordinary `tackleInbounds`, `playerOutbounds`, and `touchdown` endings with their existing participant rules. A return can fumble. Own-Team recovery uses the shared recovery-movement rules within Punt; an effective lost return fumble starts a separate Fumble Play. Punt-return safeties and touchbacks caused by return fumbles are excluded.

### Blocked punt

A blocked punt ends the action: `snap → punt → puntBlocked → possessionChange`. The receiving Team takes possession at the punter's spot, 15 yards behind the line of scrimmage, the usual NFL punting depth. When that spot would be in or behind the kicking Team's end zone, the receiving Team takes possession at the kicking Team's 1-yard line instead. `punt.eventYards` records this movement in the kicking Team's direction: −15, or the shorter distance to the 1-yard line, such as −9 from the kicking Team's 10. With field-position context the value must match exactly; without it, it must lie from −15 through 0.

`puntBlocked` names the punter and blocker and has null Event Yards. Both Players on possession change are null because no recovery is recorded. Recoveries, returns, out-of-bounds outcomes, and safeties after a block are excluded. This approximates the NFL, where either Team may recover a blocked punt behind the line, but a kicking-Team recovery on fourth down short of the line to gain still gives the ball to the receiving Team (NFL Rule 9-3-1).

Punt Play Yard Gain is null, as for Kickoff. Event distances are still recorded.

An ordinary unblocked punt records signed distance from the line of scrimmage to reception, downing, or out-of-bounds position in the kicking Team's direction. Punt return records subsequent movement separately. On a touchback, punt distance is measured only to the receiving Team's goal line, ignoring end-zone depth. Touchback Event Yards is null; the Rulebook awards placement.

A blocked punt retains Play Type Punt. An actual punt occurred; the block does not change classification.

### Event participants

Named roles are required unless marked optional. None means null. Punt records signed kick movement, return records receiving-team movement, and fumbleRecovered records signed own-recovery movement. Other Events have null Event Yards.

| Event | Main Player | Related Player |
| --- | --- | --- |
| `snap` | Punter | Same-Team OL Player |
| `punt` | Punter | None |
| `puntBlocked` | Punter | Blocker |
| `possessionChange` | None | Receiver when present; otherwise None |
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
| `playerOutbounds` | Returner | Opponent forcing them out, or None |
| `touchdown` | Scorer | None |

Possession change retains pre-Event possession. No-return and blocked-punt possession changes have no Players except the fair-catch branch, which records the receiver as Related Player. Recovery names are relative to the immediately preceding fumble.

### Branch participants

A is the kicking Team; B is the receiving Team. N is `snap → punt → possessionChange → puntReturn`. All Punt Plays have null Yard Gain and retain their original participant assignments.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `N → tackleInbounds` | Punter | Returner |
| `N → playerOutbounds` | Punter | Returner |
| `N → touchdown` | Punter | Returner |
| `N → fumble → fumbleRecovered(B) → tackleInbounds` | Punter | Returner |
| `snap → punt → possessionChange → fairCatch` | Punter | Receiver |
| `snap → punt → possessionChange → touchback` | Punter | None |
| `snap → punt → possessionChange → puntOutbounds` | Punter | None |
| `snap → punt → possessionChange → puntDowned` | Punter | Player downing the punt |
| `snap → punt → puntBlocked → possessionChange` | Punter | Blocker |

Base recovery-ending tackles are playerless; own-recovery expansions permit named endings. Return safeties, return-fumble touchbacks, and every recovery, return, or safety after a block are excluded.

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

A blocked Field Goal ends the action, as described below. An unblocked miss normally ends immediately; when a missed field-goal return is recorded it uses `possessionChange → fieldGoalReturn` and the ordinary return endings. A lost return fumble starts a separate Fumble Play. Fake Field Goals remain excluded.

A blocked Field Goal uses `snap → fieldGoalKick → fieldGoalBlocked → possessionChange`. The defending Team takes possession at the holder's spot, 7 yards behind the line of scrimmage, or at the kicking Team's 1-yard line when that is closer. NFL Rule 11-4-2 places an unsuccessful field goal at the spot of the kick or the 20-yard line, but its exception (2) excludes kicks ending behind the line; those follow the general scrimmage-kick rules, where the ball belongs where it is recovered (Rule 9-3). The holder's spot stands in for that recovery point. `fieldGoalBlocked` names the kicker and blocker; both Players on possession change are null. Recoveries, returns, and out-of-bounds outcomes after a block are excluded.

Missed Field Goal returns use `tackleInbounds`, `playerOutbounds`, or `touchdown`, with existing participant rules. A return may fumble. Own-Team recovery uses the shared recovery-movement rules within Field Goal; an effective lost return fumble starts a separate Fumble Play. Return safeties and kicking-Team recovery safeties are excluded.

Field Goal Play Yard Gain records NFL field-goal distance when good, and null when missed or blocked. The [NFL Guide for Statisticians, Field Goals section](https://www.nflgsis.com/gsis/documentation/stadiumguides/guide_for_statisticians.pdf) measures the field goal from the spot of the kick, not the line of scrimmage. For example, with the line at the opponent's 30 and the kick at its 37, a good Field Goal records 47 on the Play, including the 10-yard end zone. Seven yards behind the line is an example, not a required kick-placement rule. Kick-placement generation details remain deferred.

`fieldGoalKick.eventYards` is null for good and unblocked missed kicks. For a blocked kick it records −7, or the shorter distance to the kicking Team's 1-yard line, in the kicking Team's direction; with field-position context the value must match exactly, and without it, it must lie from −7 through 0. The Play records null. Return Event Yards records missed-kick return movement separately. `fieldGoalGood.eventYards` is null; successful kick distance is recorded on the Play rather than duplicated as Event movement.

Touchbacks caused by Field Goal return fumbles are excluded. Play Main Player is the kicker throughout; Play Related Player is null for good or unblocked missed kicks, and the blocker for a blocked kick.

### Event participants

Named roles are required unless marked optional. None means null. Event Yards is null except for the blocked-kick spot on `fieldGoalKick` and signed return movement on `fieldGoalReturn`.

| Event | Main Player | Related Player |
| --- | --- | --- |
| `snap` | Holder | Same-Team OL Player |
| `fieldGoalKick` | Kicker | None |
| `fieldGoalGood` | Kicker | None |
| `fieldGoalMissed` | Kicker | None |
| `fieldGoalBlocked` | Kicker | Blocker |
| `possessionChange` | None | Returner after a miss; None after a block |
| `fieldGoalReturn` | Returner after a miss | None |
| `fumble` | Fumbling returner | Opponent forcing it, optional |
| `fumbleRecovered` | None | Recoverer |
| `fumbleLost` | None | Recoverer |
| `tackleInbounds`, ordinary | Returner | Tackler |
| `tackleInbounds`, after recovery that ends action | None | None |
| `playerOutbounds` | Returner | Opponent forcing them out, or None |
| `touchdown` | Scorer | None |

### Branch participants

A is the kicking Team; B is the defending Team. Each branch ends on its last listed Event.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `snap → fieldGoalKick → fieldGoalGood` | Kicker | None |
| `snap → fieldGoalKick → fieldGoalMissed` | Kicker | None |
| `snap → fieldGoalKick → fieldGoalBlocked → possessionChange` | Kicker | Blocker |
## Two Point Conversion

Plays retain Type Two Point Conversion whether the action is a run, pass, scramble, sack, or interception. The conversion context determines classification.

Reuse Rush and Pass openings without a separate `twoPointConversion` setup Event. Examples include `snap → handoff → run`, `snap → run`, and `snap → dropback → passComplete`.

Offensive success ends with `twoPointConversionGood` instead of touchdown. It identifies the scorer as Main Player, has no Related Player, and has null Event Yards. The Rulebook awards two points.

Defensive returns and safety branches are excluded. Unsuccessful attempts append `twoPointConversionFailed` after the action-ending Event, such as a tackle or incomplete pass. Failure is the final Event, has no associated Players, and has null Event Yards.

An interception uses `snap → dropback → interception → twoPointConversionFailed`. No possession-change Event is recorded.

Fumbles are excluded. A conversion containing `fumble`, `fumbleRecovered`, or `fumbleLost` is an unsupported sequence, so the shared own-team recovery and fumble-limit rules never apply to it.

Two Point Conversion belongs to the touchdown Drive when that Drive's Team scored. After a transition or defending-Team return touchdown it is a Transition Play. Play Yard Gain is null on success and failure. Movement Events retain their ordinary signed distances on run, completion, sack, and interception. Incompletion records signed intended depth or null and never contributes to movement. Setup, ending, and conversion-result Events have null Event Yards.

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
| `tackleInbounds` | Ball carrier | Tackler |
| `playerOutbounds` | Ball carrier | Opponent forcing them out, or None |
| `twoPointConversionGood` | Scorer | None |
| `twoPointConversionFailed` | None | None |

### Branch participants

The prefixes below abbreviate complete openings. H means `snap → handoff → run`; K means `snap → run`; R means `snap → dropback → run`; C means `snap → dropback → passComplete`; S means `snap → dropback → sack`; D means `snap → dropback`.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `H → twoPointConversionGood` | Runner | QB |
| `K → twoPointConversionGood` | QB | None |
| `R → twoPointConversionGood` | QB | None |
| `C → twoPointConversionGood` | QB | Receiver |
| `H → tackleInbounds → twoPointConversionFailed` | Runner | QB |
| `H → playerOutbounds → twoPointConversionFailed` | Runner | QB |
| `K → tackleInbounds → twoPointConversionFailed` | QB | None |
| `K → playerOutbounds → twoPointConversionFailed` | QB | None |
| `R → tackleInbounds → twoPointConversionFailed` | QB | None |
| `R → playerOutbounds → twoPointConversionFailed` | QB | None |
| `C → tackleInbounds → twoPointConversionFailed` | QB | Receiver |
| `C → playerOutbounds → twoPointConversionFailed` | QB | Receiver |
| `S → tackleInbounds → twoPointConversionFailed` | QB | Sacker |
| `D → passIncomplete → twoPointConversionFailed` | QB | Intended receiver, optional |
| `D → interception → twoPointConversionFailed` | QB | Interceptor |

## Onside Kick

Onside Kick is separate from Kickoff because its nature and rules differ. It begins with kicking-team possession and `onsideKick` as its first Event, with no Snap. Ordinary Kickoff retains receiving-team initial possession; these Play Types need not use the same starting convention.

Onside kick returns are included as `onsideKickReturn`. Fumbles and safeties are excluded. Return endings are `tackleInbounds`, `playerOutbounds`, and `touchdown`, with their existing participant rules. Play Yard Gain is null; kick and return distances belong on Events.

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
| `playerOutbounds` | Returner | Opponent forcing them out, or None |
| `touchdown` | Scorer | None |

### Branch participants

F means `onsideKick → onsideKickFailed → possessionChange → onsideKickReturn`. Onside Kick Play Yard Gain and both Drive grouping fields are null in every branch.

| Branch | Play Main Player | Play Related Player |
| --- | --- | --- |
| `onsideKick → onsideKickSuccessful → tackleInbounds` | Kicker | Recoverer, or None if kicker recovers |
| `F → tackleInbounds` | Kicker | Receiving-team recoverer |
| `F → playerOutbounds` | Kicker | Receiving-team recoverer |
| `F → touchdown` | Kicker | Receiving-team recoverer |

All five Onside Kick branches are confirmed. Conversions after Onside Kick return touchdowns are Transition Plays.

## Interception

An effective intercepted pass reclassifies the entire original action as Interception. Main Player is the passer; Related Player is the interceptor, with the interceptor's Team. The passer may have any roster position and must receive the snap and perform the dropback. The opening snap and dropback remain in this Play. Interception distance is movement in the passing Team's direction, not credited passing yardage. Return yards belong to the interceptor's return statistics.

### Event participants

| Event | Main Player | Related Player | Event Yards |
|---|---|---|---|
| `interception` | Passer | Interceptor | Distance to interception, capped at goal line |
| `possessionChange` | None | Interceptor | Null |
| `interceptionReturn` | Interceptor | None | Signed return movement |
| `touchback` | Interceptor | None | Null |

### Branch participants

| Branch | Play Main Player | Play Related Player |
|---|---|---|
| `snap → dropback → interception → possessionChange → interceptionReturn → tackleInbounds` | Passer | Interceptor |
| `snap → dropback → interception → possessionChange → interceptionReturn → playerOutbounds` | Passer | Interceptor |
| `snap → dropback → interception → possessionChange → interceptionReturn → touchdown` | Passer | Interceptor |
| `snap → dropback → interception → possessionChange → interceptionReturn → touchback` | Passer | Interceptor |

An interception touchback retains a zero-yard return and permits the existing optional tackle before touchback. Own-Team recovery during the return stays in this Play. If the returner loses a fumble, the Interception Play ends after its preceding return movement; the next Fumble Play begins at `fumble`. This boundary requires the following continuation records, not an invented tackle. A penalty cancelling the interception instead produces one Penalty Play with cancelled interception and possession-change Events.

## Fumble

An effective lost fumble reclassifies the original Rush or Pass as Fumble. Main Player is the fumbler; Related Player is the opposing recoverer and its Team, or null when the ball is awarded without recovery. Opening action Events retain their own Players and credited rushing, passing, or receiving results. Own-Team recovery without an effective lost fumble retains the original Play Type.

A subsequent lost fumble during a return starts a separate Fumble Play at its `fumble` Event. Its Possession Team is the returner's Team, and its Yard Gain covers only this new row. The preceding Interception, Fumble, Punt, Kickoff, or Field Goal Play ends after its return movement. Continuation Fumble Plays have no Drive. For a Fumble following an Interception, the separately identified Initial Game State copies the Interception's values, not a mid-action snapshot.

### Event participants

| Event | Main Player | Related Player | Event Yards |
|---|---|---|---|
| `fumble` | Fumbler | Opponent forcing it, optional | Null, except existing direct-dropback loss |
| `fumbleLost` | None | Opponent recoverer | Null |
| `possessionChange` | None | Opponent recoverer, or None if unrecovered | Null |
| `fumbleReturn` | Recoverer | None | Signed movement, credited as rushing yards |
| `touchback`, recovered | Recoverer | None | Null |
| `touchback`, unrecovered | None | None | Null |

### Branch participants

P expands as in Rush: a lost fumble can follow a handoff, a QB keeper, or a scramble.

| Branch | Play Main Player | Play Related Player |
|---|---|---|
| `P → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds` | Runner | Recoverer |
| `snap → dropback → passComplete → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds` | Receiver | Recoverer |
| `snap → dropback → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds` | QB | Recoverer |
| `snap → dropback → sack → fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds` | QB | Recoverer |
| `fumble → fumbleLost → possessionChange → fumbleReturn → tackleInbounds` | Returner losing ball | Recoverer |
| `snap → handoff → run → fumble → fumbleLost → possessionChange → touchback` | Runner | Recoverer |
| `snap → handoff → run → fumble → possessionChange → touchback` | Runner | None |

Ordinary return endings also include named out-of-bounds and touchdown endings. Original offensive-fumble touchbacks use the Rulebook's awarded position for Play Yard Gain; no return is required. Return-fumble touchbacks and return safeties remain excluded. A cancelled lost fumble does not create an effective possession change and remains in a Penalty Play.

## Penalty

Penalty is an outcome Play Type, not a Play Sheet starting action. Before-snap accepted fouls contain no snap. An accepted penalty cancelling an original action keeps its historical action Events in one Penalty Play. With a standing possession change, enforcement is a separate Penalty Play. A foul enforced on the next Play after a score that stands is also a separate Penalty Play, recorded `tackOn`, with the Possession Team that next has the ball. A Penalty Play that cancels a two-point conversion keeps its outcome Event, which identifies the attempt. A preserved run and tack-on enforcement also form separate Plays.

### Event participants

| Event | Main Player | Related Player | Event Details | Event Yards |
|---|---|---|---|---|
| `flag` | Fouler on Possession Team, if any | Opposing fouler, if any | Supported Foul Name | Foul spot for an accepted spot foul, otherwise null |
| `penaltyAccepted` | None | None | `scrimmage`, `spotFoul`, `tackOn`, or `kickEndOrFoulSpot` | Actual signed enforced yards |
| `penaltyDeclined` | None | None | Null | Null |
| `penaltiesOffset` | None | None | Null | Null |

### Branch participants

| Branch | Play Main Player | Play Related Player |
|---|---|---|
| `flag → penaltyAccepted` | Possession Team fouler, or None | Opposing fouler, or None |
| `flag → flag → penaltiesOffset` | Possession Team fouler, or None | Opposing fouler, or None |

Flags retain their positions within action Events and need not be adjacent to each other or outcomes. A flag during a preserved run remains there; its following enforcement Play may contain only `penaltyAccepted`. Accepted and declined outcomes do not link to individual flags. A declined foul retains the original action type and summary Players. The final outcome is Play End in its containing Play.

At most two flags and one acceptance apply across original action and enforcement together. Allowed outcome combinations are one acceptance, one decline, two declines, decline followed by acceptance, or offsetting. Offsetting Play Yard Gain is zero; accepted Penalty Yard Gain equals actual enforcement. Its Event Yards record the foul spot only for the flag of an accepted `spotFoul`: the signed distance from the action's starting spot, toward the goal of the flag's Possession Team (spec Q9). Every other flag has null Event Yards. `kickEndOrFoulSpot` records a receiving-team foul during a Punt, enforced from whichever of the end of the kick and the foul spot is worse for the receivers (NFLRB 9-5-1-Item 4); its flag records the foul spot, like `spotFoul`. A spot foul's acceptance yards count from the foul spot, so its Penalty Yard Gain is the ball's movement from the Penalty Play's starting spot to the enforced spot. After a return that stands, the return after the foul may be recorded as cancelled. Main Player belongs to the Penalty Play's Possession Team; an opposing fouler uses Related Player and Related Player Team. Offsetting records both foulers when known.

Every Event has recorded status. Flags and outcomes are always TRUE. Accepted penalties can cancel selected action Events, and offsetting can cancel action; FALSE Events contribute no result to stats, score, or effective possession. FALSE requires acceptance or offsetting in the same Play, or acceptance in the immediately following Penalty Play. Historical sequence remains intact and cancellation alone does not reverse elapsed time. A cancelled touchdown awards nothing.

The supported Foul Names and unnamed Team variants are defined in the [logical model](./LOGICAL-DATA-MODEL.md#penalty-event-details). Player fouls identify the Team through the named Player; unnamed Team fouls use explicit offensive or defensive categories. Generation and Rulebook decisions about acceptance, Down, awards, and timing remain outside this record model.

## Implementation boundary

The Play Types, their tables, penalty catalogue, and Drive grouping rules are confirmed. The model parsers, SQL, row mapping, completed-batch validation, and stored-database audit implement this contract.

The catalogue uses `rush` with kneel as a branch and includes `onsideKick`. Transition grouping is paired null; the [logical model](./LOGICAL-DATA-MODEL.md) contains the current representations. Completed validation accepts supplied situational facts for touchback awards and actual Field Goal distance; stored auditing reconstructs field-position context from Game States. Random generation, probabilities, and Play Sheet selection details remain deferred.

## Clock

A Clock Play records one transition. All Events are recorded and retain actual possession. The Play and its Events have null Player references and yardage. The Play belongs to a Drive when the same offensive series continues across the transition. Halftime, a score awaiting a free kick, and Game completion stay outside Drives.

| Transition | Ordered Events | Event Details |
| --- | --- | --- |
| Team Timeout | `timeout` | `possessionTeam` or `opponent` |
| Two-minute warning | `twoMinuteWarning` | Null |
| Q1 or Q3 expiry | `endOfQuarter` | Null |
| Q2 expiry | `endOfHalf → halftime` | Null |
| Tied regulation expiry | `endOfRegulation` | Null |
| Untied regulation expiry | `endOfRegulation → endOfGame` | Null |
| Supplied overtime closure | `endOfOvertime` or `endOfOvertime → endOfGame` | Null |

## Appendix: Revision history

| Version | Date | Summary of changes |
| --- | --- | --- |
| 0.81 | 2026/12/14 | Allow intercepted passes by any roster position and clarify teammate recovery yardage. |
| 0.80 | 2026/12/10 | Any same-Team OL may snap Rush, Pass, and Two Point Conversion Plays, not only a C. |
| 0.79 | 2026/12/09 | Record an `injury` Event as the last Event of a snapped or kicked Play. |
| 0.78 | 2026/12/07 | Offsetting always follows its two flags; drop the flagless legacy case. |
| 0.77 | 2026/12/06 | List lost fumbles after QB keepers and scrambles in the Fumble branch table, matching the Rush openings the Rulebook accepts. |
| 0.76 | 2026/12/06 | Say Conversion instead of Try. |
| 0.75 | 2026/12/05 | Define standalone Clock branches, Timeout attribution, and Drive grouping. |
| 0.74 | 2026/12/05 | Record enforcement after a score, and Penalty Plays that cancel a two-point conversion. |
| 0.73 | 2026/12/05 | Add `kickEndOrFoulSpot` enforcement for receiving-team fouls during a Punt. |
| 0.72 | 2026/12/05 | Place enforcement after a free kick outside all Drives. |
| 0.71 | 2026/12/05 | Locate spot fouls on flag Event Yards. |
| 0.70 | 2026/12/05 | Add the first-touch Event to new Kickoff branches. |
| 0.69 | 2026/12/04 | Stop stating a fixed number of Play Types, since more may be added. |
| 0.68 | 2026/12/04 | Rename foul category and foul type to Foul Name, the glossary term. |
| 0.67 | 2026/12/03 | Merge `tackleOutbounds` into `playerOutbounds`, which names an optional opponent who forced the exit; drop the `tackleOutbounds` branch rows. |
| 0.66 | 2026/12/03 | End blocked punts and Field Goals at the block: the opponent takes the ball at the punter's 15-yard or holder's 7-yard depth, or the kicking Team's 1-yard line. |
| 0.65 | 2026/12/03 | Exclude fumbles from Two Point Conversion; conversion actions end directly in a tackle, boundary, incompletion, interception, or result Event. |
| 0.64 | 2026/12/02 | Defer recovery statistical allocation to the four-family Metric Reference while retaining recorded movement semantics. |
| 0.63 | 2026/12/02 | Allow accurate stopped OT completion Clocks and constrain Games to one OT Period. |
| 0.62 | 2026/12/01 | Represent penalties, Interception/Fumble outcomes, split returns, reduced foul categories, and continuation grouping. |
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
