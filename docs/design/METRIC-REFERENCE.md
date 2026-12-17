# Clash Metric Reference

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.26 | Draft | 2026/12/16 |

This reference owns calculation formulas for Player Game Stats, Team Game Stats, and Rank Metrics. Entity identity and relationships belong to the [conceptual model](CONCEPTUAL-MODEL.md); property names, storage, and constraints belong to the [logical model](LOGICAL-DATA-MODEL.md). Terms follow the [glossary](../../GLOSSARY.md).

## Implemented coverage

Tickets 01–08 implement roster coverage, identity, participation, Team scores, offensive production, ball security, returns, kicking, punting, fair catches, accepted penalties, defense, advancement, Drives, and possession time. These formulas follow the available Event model and the agreed simplifications in the [feature specification](../../.scratch/done/game-stats/spec.md). NFL conventions guide the metric families but do not supply missing Events or override these formulas.

## Inputs and row coverage

Calculations take one Game, its validated Plays, Events, and Game States, and current Player records. A completed Game has exactly one final Game State, identified by Play marker 999, with no associated Play. Completion is not inferred from Clock reaching zero; overtime can end with a stopped Clock and time remaining.

The TypeScript calculator requires a completed Game and uses the existing whole-Game validator. SQL queries operate on validated stored records and select Games with a final Game State. Uncompleted Games produce no SQL summaries. Calculations do not simulate missing action or generate Game States.

Produce one Player summary per Player in either participating Team Roster, including injured Players and Players with no credited statistics, and exactly two Team summaries. Ignore Players belonging to other Teams. Use current membership, assumed unchanged throughout a Season; historical rosters are out of scope. Recalculation over identical Game and roster inputs is deterministic. Result order is Player identity for Player rows and home then away for Team rows; SQL additionally orders Games by identity.

## Shared statistical rules

These rules govern later metric additions as well as the implemented slice.

### Recorded action and conversions

Only Recorded Events contribute action statistics. Cancellation does not erase elapsed Clock time for possession-time accounting. Extra Point and Two Point Conversion action contributes only to kicking and Player and Team two-point columns, plus accepted penalties. Game scores always come from Game States, including conversion points.

### Player and Team credit

Shared additive Team metrics equal summed Player totals under the current Event validation and attribution rules. Never create an artificial Player or count credit twice.

Team-only metrics such as penalties, points, advancement, Drives, and possession time have no Player counterparts.

### Longest statistics

A Player longest is the maximum of that Player's credited signed distance within each qualifying continuing action across the completed Game. Combine self-recovery movement within an offensive action. Exclude teammate return yards from offensive longest distances. A passing candidate includes the full credited passing distance across its receivers. Use zero only when there are no qualifying actions; exclusively negative actions retain a negative maximum.

Team longest takes the maximum among qualifying Player action distances. Ignore Players with no qualifying action. A Team with no qualifying action has longest zero. Current validation requires named carriers and kickers, so every Team longest candidate belongs to a Player. Zero-yard and negative qualifying distances retain their existing meaning.

### Movement families

Only recorded movement contributes yardage. Self-recovery continues the original category. A teammate recovery on offense starts an Offensive Fumble Return. Opponent recovery movement belongs to fumble returns.

## Identifying properties

| Property in SQL and JSON | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `game_id` | `gameId` | Input Game identity | Input Game identity |
| `week` | `week` | Input Game Week | Input Game Week |
| `player_id` | `playerId` | Roster Player identity | Not applicable |
| `team_id` | `teamId` | Player's current Team | One of the Game's two Teams |
| `opponent_team_id` | `opponentTeamId` | The other participating Team | The other participating Team |

## Sideline metrics

These come from the Player's Sideline Stats in `fact_player_sideline_stats`, 0 without a row. The Game Recorder counts them while the Game is played; they are not read from Events ([ADR-0011](../adr/0011-sideline-stats-cross-checked.md)).

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `games_played` | `gamesPlayed` | 1 if `snaps` is above 0, otherwise 0: the NFL counts a Player with a snap as having played | Not stored |
| `snaps` | `snaps` | The Player's Snap Count: offense, defense, and special teams together | Not stored |
| `rush_first_downs` | `rushFirstDowns` | Rushing First Downs: first downs earned by the action on which the Player had the rushing attempt, scrambles and sacks included | Not stored; the Team's Players add up to `first_downs_rush` |
| `pass_first_downs` | `passFirstDowns` | Passing First Downs: first downs earned by a completion the Player threw | Not stored; the Team's Players add up to `first_downs_pass` |
| `receiving_first_downs` | `receivingFirstDowns` | Receiving First Downs: first downs earned by a completion the Player caught | Not stored; the Team's Players add up to `first_downs_pass` |
| `rush_fourth_down_conversions` | `rushFourthDownConversions` | Rushing First Downs earned from fourth down | Not stored |
| `pass_fourth_down_conversions` | `passFourthDownConversions` | Passing First Downs earned from fourth down | Not stored |
| `receiving_fourth_down_conversions` | `receivingFourthDownConversions` | Receiving First Downs earned from fourth down | Not stored |

A Snap Count counts the actions played out on which the Player was among the Players on Field, kickoffs and onside kicks included, once per action however many Plays it records. An action stopped by a foul before the snap does not count.

A Player First Down follows the Rulebook's final outcome of the action: a new series for the same Team after any accepted fouls, or a touchdown. A first down awarded only by a defensive foul is a Team penalty first down and goes to no Player. A replayed down earns none. Only the Player with the rushing attempt, the passer, and the receiver are credited; a later carrier after a lateral or a recovered fumble is not. Conversions never count. Each Team's Players' rushing and passing Fourth Down Conversions add up to its `fourth_down_conversions`.

## Offensive production and ball security

Only the three conversion metrics below use Recorded Two Point Conversion Events. Exclude both conversion types from other offensive metrics. Main and Related identify the named Player roles on the Event. Keep Event Yards signed except sack yards, which negate the recorded loss. Bookkeeping Events do not interrupt action-family continuity.

Offensive Team additive metrics equal summed Player credit. Current validation requires the passer, carrier, and any recovering Player to be named. Passing continuation keeps its original named passer.  Team receiving and target columns are omitted: completed passing production reconciles with named receiving production. An incompletion without an intended receiver creates no named Player target.

| Player metric | Player formula | Team formula |
| --- | --- | --- |
| `pass_attempts` | Count `passComplete`, `passIncomplete`, and `interception`, Main | Assigned Player sum |
| `pass_completions` | Count `passComplete`, Main | Assigned Player sum |
| `pass_yards` | Completion Event Yards, Main, plus continuing self-recovery movement credited to the original passer | Assigned Player sum |
| `pass_touchdowns` | Receiving-family touchdowns credited to the original passer, excluding teammate recovery scores | Assigned Player sum |
| `interceptions_thrown` | Count `interception`, Main; its Event Yards are not passing yards | Assigned Player sum |
| `pass_long` | Maximum full credited passing distance in one completion action across the Game | Maximum qualifying Player action distances |
| `sacked` | Count sacks including direct dropback fumbles, Main, excluding self-recoveries beyond scrimmage | Assigned Player sum |
| `sacked_yards` | Sum net sack losses after recovery adjustments, Main | Assigned Player sum |
| `targets` | Count `passComplete` and `passIncomplete`, Related; interceptions are excluded | Not stored |
| `receptions` | Count `passComplete`, Related | Not stored |
| `receiving_yards` | Completion Event Yards, Related, plus continuing self-recovery movement for its carrier | Not stored |
| `receiving_touchdowns` | Count touchdowns scored by the Player in the continuing receiving family | Not stored |
| `receiving_long` | Maximum sum of the Player's receiving-family movement in one action across the Game | Not stored |
| `rush_attempts` | Count `run` and `kneel`, Main. Include a passer self-recovering a sack fumble beyond scrimmage as one rush | Assigned Player sum |
| `rush_yards` | Run/kneel Event Yards, Main, plus rushing-family recovery movement for its carrier | Assigned Player sum |
| `rush_touchdowns` | Count touchdowns scored by the Player in the continuing rushing family | Assigned Player sum |
| `rush_long` | Maximum sum of the Player's rushing-family movement in one action across the Game | Maximum qualifying Player action distances |
| `fumbles` | Count `fumble`, Main, including fumbles during returns | Assigned Player sum |
| `pass_two_point_conversions` | Successful Two Point Conversion pass, credited to the passer | Assigned Player sum |
| `receiving_two_point_conversions` | Successful Two Point Conversion catch, credited to the receiver | Not stored |
| `rush_two_point_conversions` | Successful Two Point Conversion run, credited to the runner | Assigned Player sum |
| `pick_sixes_thrown` | Interception returned for a Touchdown on the same action, charged to the passer | Assigned Player sum |
| `offensive_fumble_returns` | Count teammate recoveries on offense before a change of possession, including zero-yard recoveries | Assigned Player sum |
| `offensive_fumble_return_yards` | Signed teammate recovery movement after reducing any loss up to scrimmage | Assigned Player sum |
| `offensive_fumble_return_touchdowns` | Touchdowns scored on offensive teammate recovery movement, exclusive of rushing and receiving | Assigned Player sum |
| `pass_touchdowns_40_plus` | Pass Touchdowns with at least 40 credited yards in the action | Assigned Player sum |
| `rush_touchdowns_40_plus` | Rush Touchdowns with at least 40 credited yards in the action | Assigned Player sum |
| `receiving_touchdowns_40_plus` | Receiving Touchdowns with at least 40 credited yards in the action | Not stored |
| `fumbles_lost` | Count effective Fumble Plays, credited to the Play's Main Player, including return continuations and unrecovered offensive-fumble touchbacks | Assigned Player sum |

### Recovery attribution and exceptions

- Self-recovery continues the current category without a new attempt or reception. Combine the receiver’s movement for both the receiver and passer. Count a 40+ yard Touchdown once for each qualifying role, including exactly 40 yards.
- Credit a teammate recovery on offense separately, even at zero yards. Positive advances first offset the remaining loss to scrimmage in the original category. Credit any excess or backward movement as signed Offensive Fumble Return Yards. Exclude those yards from total offense. Only the recoverer earns an Offensive Fumble Return Touchdown.
- A fumble immediately after a dropback counts as a sack and a fumble. A passer recovering their own sack fumble retains a sack for the net loss through scrimmage. Beyond scrimmage, replace the sack on both sides with a rush for the net gain. A teammate advance can reduce sack yards to zero but preserves the sack.
- Opponent possession ends offensive-family credit. Returning or later recovering the ball does not restart the original offense's family, even if that Team regains possession. Return movement is excluded from offensive yards; ball-security counts still apply.
- A blocked kick ends the action, so it contributes no rushing; the negative kick distance to the spot of the block is never rushing yardage.
- A qualifying zero-yard action can supply a zero longest candidate. A roster row with no action cannot override a negative longest.
- Incomplete intended depth is not passing or receiving yardage. Cancelled Events never contribute. Conversion attempts only earn the dedicated conversion credits on success.

### Derived Team metrics

| Metric | Formula |
| --- | --- |
| `net_pass_yards` | `pass_yards - sacked_yards` |
| `total_yards` | `net_pass_yards + rush_yards` |
| `turnovers` | `interceptions_thrown + fumbles_lost` |

Recovery movement is already included in its family; never add it twice to total yards. Opponent returns are excluded. Turnovers on downs are not part of `turnovers`.

## Returns

Only Recorded return action outside conversions counts. The initiating return Event starts the statistical action and names its first carrier as Main Player. A zero-yard recorded return is still an action. An own-Team recovery continues that action and category, crediting its Related Player's signed movement without another return count. An effective opponent possession change ends the category; an explicit subsequent `fumbleReturn` starts a fumble-return action. Stored continuation Plays preserve those possession boundaries rather than inventing an additional return for the previous carrier.

Every return metric below is shared with the Team. Additive Team totals equal summed Player credit. Returners, own-Team recovering Players, and touchdown carriers must be named. Each Team longest uses the maximum of qualifying Player action distances.

| Metric | Player formula | Team formula |
| --- | --- | --- |
| `kick_returns` | Count `kickoffReturn` and `onsideKickReturn`, Main | Assigned Player sum |
| `kick_return_yards` | Sum kick-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned Player sum |
| `kick_return_touchdowns` | Count touchdowns scored by the Player in the continuing kick-return category | Assigned Player sum |
| `kick_return_long` | Maximum of the Player's signed movement in one kick-return action across the Game | Maximum qualifying Player action distances |
| `punt_returns` | Count `puntReturn`, Main | Assigned Player sum |
| `punt_return_yards` | Sum punt-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned Player sum |
| `punt_return_touchdowns` | Count touchdowns scored by the Player in the continuing punt-return category | Assigned Player sum |
| `punt_return_long` | Maximum of the Player's signed movement in one punt-return action across the Game | Maximum qualifying Player action distances |
| `interception_return_yards` | Sum `interceptionReturn` Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned Player sum |
| `interception_return_touchdowns` | Count touchdowns scored by the Player in the continuing interception-return category | Assigned Player sum |
| `interception_return_long` | Maximum of the Player's signed movement in one interception-return action across the Game | Maximum qualifying Player action distances |
| `fumble_returns` | Count `fumbleReturn`, Main; recovery without a return action adds no count | Assigned Player sum |
| `fumble_return_yards` | Sum fumble-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned Player sum |
| `fumble_return_touchdowns` | Count touchdowns scored by the Player in the continuing fumble-return category | Assigned Player sum |
| `fumble_return_long` | Maximum of the Player's signed movement in one fumble-return action across the Game | Maximum qualifying Player action distances |
| `field_goal_returns` | Count `fieldGoalReturn`, Main, after an unblocked miss | Assigned Player sum |
| `field_goal_return_yards` | Sum field-goal-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned Player sum |
| `field_goal_return_touchdowns` | Count touchdowns scored by the Player in the continuing field-goal-return category | Assigned Player sum |
| `field_goal_return_long` | Maximum of the Player's signed movement in one field-goal-return action across the Game | Maximum qualifying Player action distances |

### Return exceptions and worked examples

- A Player returns 20 yards, fumbles, recovers, and gains another 5: one return, 25 yards, longest 25. If a teammate gains the last 5, their line has no additional return, 5 yards, and longest 5; the first carrier retains 20 yards and longest 20. Team longest follows the agreed maximum of Player values rather than combining different carriers.
- A 20-yard interception return followed by a teammate's 35-yard recovery touchdown gives Team 55 return yards and longest 35. The teammate receives the return touchdown; neither receives a rushing or receiving touchdown.
- A returner losing a fumble starts a continuation Fumble Play. A subsequent opponent `fumbleReturn` credits the new Team and family. It does not extend the former interception, kick, punt, or field-goal return. Even if the original offense regains the ball, this movement remains returns.
- A recovery followed by a playerless ending without a return Event earns no return count. Kickoff touchbacks and punt fair catches likewise add no return. A recorded zero-yard return still counts where a return-count property exists.
- Interception returns have the three specified movement/scoring properties; there is no separate `interception_returns` column. The defensive `interceptions` count below supplies the interception count.
- Onside-kick returns share kickoff-return properties. Their Event grammar excludes fumbles; this feature does not broaden that grammar. Own-Team recovery rules apply where the underlying Play Type supports them.
- Fair catches and kicking totals have their own formulas below. Accepted conversion penalties count under the penalty formulas below. No return statistics come from Extra Point or Two Point Conversion action.
- Blocked kicks have no returns. Missed field-goal returns use the field-goal-return properties, and kick-travel distance is never used as return yards.

## Kicking, punting, and fair catches

Only Recorded Events count. Kicking credit identifies the kicker rather than the returner: field-goal, extra-point, and punt Events use Main Player; kickoff and onside-kick Events use Related Player. An ordinary kickoff's possessing Team is the receiver, so kicker and Team kicking credit belong to its opponent. Onside-kick initial possession already identifies the kicking Team. Fair catches credit Main Player and that Player's Team. Extra Point kicking counts, while ordinary conversion action remains excluded from other categories.

Every kicking, punting, and fair-catch metric below is shared with the Team. Additive Team totals equal summed Player credit because validation requires the kicker, punter, or catcher to be named. Both longest metrics use qualifying Player maxima rather than sums.

### Field-goal distance

For a made field goal, use recorded Play `yardGain`. For misses and blocks, use `yardsToGoal + 10 − fieldGoalKick.eventYards`. A null historical spot defaults to −7. Apply the same distance to the attempt and made bands.

| Metric | Player formula | Team formula |
| --- | --- | --- |
| `fg_attempts_0_19` | Count `fieldGoalKick`, Main, with distance in 0–19 | Assigned Player sum |
| `fg_made_0_19` | Count `fieldGoalKick`, Main, with distance in 0–19 and a Recorded `fieldGoalGood` in that Play | Assigned Player sum |
| `fg_attempts_20_29` | Count `fieldGoalKick`, Main, with distance in 20–29 | Assigned Player sum |
| `fg_made_20_29` | Count `fieldGoalKick`, Main, with distance in 20–29 and a Recorded `fieldGoalGood` in that Play | Assigned Player sum |
| `fg_attempts_30_39` | Count `fieldGoalKick`, Main, with distance in 30–39 | Assigned Player sum |
| `fg_made_30_39` | Count `fieldGoalKick`, Main, with distance in 30–39 and a Recorded `fieldGoalGood` in that Play | Assigned Player sum |
| `fg_attempts_40_49` | Count `fieldGoalKick`, Main, with distance in 40–49 | Assigned Player sum |
| `fg_made_40_49` | Count `fieldGoalKick`, Main, with distance in 40–49 and a Recorded `fieldGoalGood` in that Play | Assigned Player sum |
| `fg_attempts_50_59` | Count `fieldGoalKick`, Main, with distance in 50–59 | Assigned Player sum |
| `fg_attempts_60_plus` | Count `fieldGoalKick`, Main, with distance in 60+ | Assigned Player sum |
| `fg_made_50_59` | Count `fieldGoalKick`, Main, with distance in 50–59 and a Recorded `fieldGoalGood` in that Play | Assigned Player sum |
| `fg_made_60_plus` | Count `fieldGoalKick`, Main, with distance in 60+ and a Recorded `fieldGoalGood` in that Play | Assigned Player sum |
| `fg_blocked` | Count `fieldGoalBlocked`, Related Player (blocker) | Assigned Player sum |
| `fg_long` | Maximum actual distance of a made field goal across the Game; 0 when none | Maximum qualifying Player action distances |
| `xp_attempts` | Count `extraPointKick`, Main | Assigned Player sum |
| `xp_made` | Count `extraPointGood`, Main | Assigned Player sum |
| `xp_blocked` | Count `extraPointBlocked`, Related Player (blocker) | Assigned Player sum |
| `kickoffs` | Count `kickoff`, Related | Assigned Player sum |
| `kickoff_yards` | Sum negated `kickoff` Event Yards, Related | Assigned Player sum |
| `kickoff_touchbacks` | Count the Player's kickoff Events whose action has a Recorded touchback | Assigned Player sum |
| `onside_kicks` | Count `onsideKick`, Related | Assigned Player sum |
| `onside_kicks_recovered` | Count the Player's onside-kick Events with Recorded `onsideKickSuccessful` | Assigned Player sum |
| `punts` | Count `punt`, Main, including blocked kicks | Assigned Player sum |
| `punt_yards` | Sum signed `punt` Event Yards, Main; a blocked punt's distance to the spot of the block stays signed | Assigned Player sum |
| `punt_long` | Maximum signed punt distance across the Game; 0 only when none | Maximum qualifying Player action distances |
| `punts_inside_20` | Count the Player's qualifying punts by the final-award rule below | Assigned Player sum |
| `punt_touchbacks` | Count the Player's punts whose complete action has a Recorded touchback | Assigned Player sum |
| `punts_blocked` | Count `puntBlocked`, Related Player (blocker) | Assigned Player sum |
| `fair_catches` | Count `fairCatch`, Main, on punts and kickoffs; add no return count | Assigned Player sum |

### Inside-20 and other exceptions

A punt is inside the 20 when its receiving Team is awarded possession inside its own 20 after the complete action. Use that awarded Game State's `yardsToGoal > 80`. Exactly 80 is the 20-yard line and does not count. Include return movement, recoveries, continuation Fumble Plays, and linked penalty enforcement. Exclude blocked punts, touchbacks, and outcomes awarding possession to the kicking Team, regardless of spot.

Linked enforcement is a following Penalty Play without its own flag, using the preceding action's flag. A following independent foul with its own flag starts a separate action and does not change the earlier punt's statistical award. Thus a punt awarding the receiving Team its own 20, followed by linked enforcement to its own 15, counts inside-20; a separate false start moving it to the same 15 does not. Recorded boundaries are validated before calculation.

- Field-goal longest is a direct maximum of made distances, never a sum and never the unsuccessful-attempt estimate. Two makes of 47 and 35 produce longest 47.
- Punt longest follows signed Event movement. A Game with only a recorded blocked punt of −15 has longest −15; unused roster rows cannot override it with zero.
- The punter keeps the punt attempt and signed distance. Every blocked kick credits the Related Player and Related Player Team with the block.
- A missed or blocked extra point still counts as an attempt; only `extraPointGood` counts as made.
- Fair catches combine kickoff and punt catches. Recovery without a return Event, touchbacks, and fair catches do not create a return count.
- Cancellation removes kicking action credit but does not erase elapsed Clock time. Kicking metrics add no offensive movement, and points still come from Game States.

## Accepted penalties

Only Recorded `penaltyAccepted` Events contribute. Declined and offsetting outcomes add neither accepted-foul counts nor penalty yards. Accepted fouls during either conversion type still count; cancelled underlying action does not remove an accepted foul.

Penalties are Team-only metrics, as in the NFL Guide for Statisticians, which records "a penalty and penalty yardage ... against the offending team" and keeps no individual penalty statistic. Flags still name the fouling Player when known; that Player counts as having played in the Game.

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `penalties` | `penalties` | Not stored | Count accepted outcomes attributed to the Team by the flag rules below |
| `penalty_yards` | `penaltyYards` | Not stored | Sum absolute `penaltyAccepted` Event Yards for those outcomes |

An accepted outcome uses Recorded flags from its own Play. A Penalty Play without its own flag uses flags from the immediately preceding Play. Sort candidate flags by Event order. One candidate receives the foul. With multiple candidates, use the first flag whose Team the enforcement moves backwards; for zero-yard enforcement, use the first candidate. Credit one foul and all its enforced yards to that selected flag, even when several named flags belong to the same Team.

A flag naming a Main Player belongs to its Possession Team. Otherwise, a named Related Player uses Related Player Team. For unnamed flags, a recognized defensive foul belongs to the opponent of the flag's Possession Team; other valid Foul Names belong to its Possession Team. The selected flag's Main Player, otherwise its Related Player, is the fouler; a flag naming neither Player is a Team foul.

This first-match rule is an intentional simplification: the Event model does not link an accepted outcome to one specific flag. It counts each accepted foul once, without fractional or duplicated credit. Enforcement yards remain positive penalty-yard totals, regardless of the signed movement in the Event.

## Defense

Only Recorded defensive action outside Extra Point and Two Point Conversion Plays counts. Ignore flag and penalty-outcome bookkeeping when identifying adjacent action. For tackle and sack credit, the defender belongs to the opponent of the Event's Possession Team. Recovery credit uses the recovering Team.

Every defensive metric below is shared by Players and Teams. Additive Team totals equal summed Player credit; every safety follows a named tackle. Other defensive credit requires a named actor, or is not awarded when attribution is absent. No artificial Player is created.

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `tackles_solo` | `tacklesSolo` | Named Related Player on `tackleInbounds` or `playerOutbounds` without preceding `tackleAssist`; also the sacker on a sack directly followed by a fumble | Assigned Player sum |
| `tackles_assisted` | `tacklesAssisted` | Count `tackleAssist`, Related, and the named Related Player on its following tackle | Assigned Player sum |
| `tackles_for_loss` | `tacklesForLoss` | Count each sack for its Related Player; credit the defender and assistant ending a negative `run`; also credit a distinct sack assistant | Assigned Player sum |
| `sacks` | `sacks` | Count sacks including direct dropback fumbles, Related, excluding passer self-recoveries beyond scrimmage | Include sacks without a named defender |
| `interceptions` | `interceptions` | Count `interception`, Related | Assigned Player sum |
| `forced_fumbles` | `forcedFumbles` | Count `fumble` with the Player named as Related | Assigned Player sum |
| `fumble_recoveries` | `fumbleRecoveries` | Count `fumbleRecovered` and `fumbleLost`, Related | Assigned Player sum |
| `safeties` | `safeties` | Count `safety` for the final named tackler immediately before it | Assigned Player sum |

A direct dropback fumble scored as a sack credits the named forcer with a sack, tackle for loss and solo tackle. Without a named forcer only the Team receives a sack. A sack Event supplies its own sack and tackle-for-loss credit even when it has no tackle Event. A sack immediately followed by a fumble also supplies one solo tackle for the sacker. A later recovery tackle is a separate tackle. A normal sack-ending tackle supplies the tackle credit without another implicit solo tackle. A distinct assistant can receive assisted-tackle and tackle-for-loss credit; the sacker's tackle for loss is counted once.

A later recovery or return ending does not inherit the preceding rush loss or sack. Negative return yards, kneels, and recovery advances do not create tackle-for-loss credit under this Event-based rule. A named fumble forcer receives forced-fumble credit independently of any tackle; a playerless fumble creates no inferred forced fumble.

`fumbleRecovered` belongs to the Event's Possession Team; `fumbleLost` belongs to its opponent. Current validation requires a named Related Player recoverer for both Events. A fumble ending in a touchback without a recovery Event adds no recovery. Recovering one's own fumble counts where the Event records that recovery.

For an assisted safety, only the final named tackler receives the safety. The assistant receives assisted-tackle credit but no safety. Each safety therefore contributes one Team safety. Interception return production remains in the return formulas and is not counted twice here.

## Advancement and down efficiency

These metrics are Team-only. Player properties are not stored. Initial and awarded Game States determine the down, Possession Team, and line to gain. Recorded continuing action determines whether earned advancement belongs to rushing or passing, even when the stored Play Type is Fumble or Penalty.

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `first_downs_rush` | `firstDownsRush` | Not stored | Count qualifying action-earned first downs in the continuing rushing family |
| `first_downs_pass` | `firstDownsPass` | Not stored | Count qualifying action-earned first downs in the continuing passing family |
| `first_downs_penalty` | `firstDownsPenalty` | Not stored | Count independently awarded first downs from accepted defensive enforcement |
| `first_downs` | `firstDowns` | Not stored | `first_downs_rush + first_downs_pass + first_downs_penalty` |
| `third_down_attempts` | `thirdDownAttempts` | Not stored | Count actions starting on down 3 with a credited rushing attempt, pass attempt, or sack, subject to the replay exclusion below |
| `third_down_conversions` | `thirdDownConversions` | Not stored | Count those attempts that earn a rushing or passing first down |
| `fourth_down_attempts` | `fourthDownAttempts` | Not stored | Same attempt rule for down 4 |
| `fourth_down_conversions` | `fourthDownConversions` | Not stored | Same conversion rule for down 4 |
| `two_point_attempts` | `twoPointAttempts` | Not stored | Count Two Point Conversion Plays for the Possession Team |
| `two_point_made` | `twoPointMade` | Not stored | Count those Plays with Recorded `twoPointConversionGood` |

An action beginning with a down earns a rushing or passing first down when the next Play begins with the same Possession Team at down 1 in the same Drive. When that action has accepted defensive enforcement, its recorded gain must also reach the line to gain, so penalty-only advancement is not misclassified as action-earned. A touchdown in that continuing family also earns a first down, even when its gain is shorter than the line to gain. At a Period boundary or final Game State, reaching Initial Yards To Down earns a first down without a following Play. Sum the signed recorded movement before any opponent possession, including the family's own-Team recovery movement. An opponent possession change prevents action-earned first-down credit, even if the original Team recovers later. Return touchdowns supply no first down.

An accepted defensive penalty can independently award a penalty first down when the resulting state keeps the offense at down 1 and its enforcement starts with a down and Yards To Down. Let `gain = initial yardsToGoal - awarded yardsToGoal` for the enforcement Play. A reset is observable when the initial down is not 1, `gain >= initial yardsToDown`, or awarded Yards To Down exceeds `initial yardsToDown - gain`. This last test distinguishes a new series from ordinary first-down distance reduction. An unchanged first-and-goal series cannot establish an automatic penalty first down from these fields alone. A down-1 state alone does not prove both an action-earned and a penalty-earned first down. When action and enforcement share one Play, action-earned credit suppresses an inferred penalty first down. A retained action followed by a separate enforcement Play that independently resets the series can count one in each category. Separate enforcement Plays retain the originating flag relationship.

A penalty-only first down supplies no third- or fourth-down conversion. Cancelled action supplies no attempt or conversion. Clash excludes the attempt and conversion whenever accepted offensive enforcement makes the same Team replay the same down, regardless of enforcement spot; credited Player yards remain. Retained earned advancement remains eligible when later enforcement does not trigger that replay rule. Conversions contribute only their dedicated two-point or kicking metrics and accepted penalties.

## Drives and possession time

These metrics are Team-only, with no Player properties.

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `drives` | `drives` | Not stored | Count distinct nonnull Drive numbers for which the Team is Possession Team |
| `drive_start_yards` | `driveStartYards` | Not stored | Sum `100 - initial yardsToGoal` for the first Play of each Team Drive |
| `time_of_possession` | `timeOfPossession` | Not stored | Sum attributed Play Duration and observed running-Clock gaps, in seconds |

Drive starting positions measure distance from the Team's own goal line. Divide the sum by Drives to calculate an average; no average column is stored. Kickoffs, onside kicks, return-fumble continuations, and post-turnover enforcement without a Drive number create no Drive. A separate tack-on penalty that retains a Drive number remains in that Drive.

Possession time counts every observed elapsed Game Clock interval once. Each Play contributes its full Duration, including cancelled historical action. A running-Clock gap within a Period is the previous effective ending Clock minus the next Initial Clock. A stopped Clock contributes no inter-Play time. At a Period transition after a running Clock, credit its remaining ending Clock through expiry; do not invent time before the first observed state of the next Period. Real time while the Clock is stopped is excluded.

A continuation Fumble Play copies the preceding Initial Game State. Its effective starting Clock is the preceding Play's effective ending Clock, not the copied value. Subtract each continuation's Duration once. Linked enforcement belongs to the original action; its own state supplies its actual Clock snapshot. A following independent foul with its own flag begins a separate action.

For an ordinary action, its starter receives all action Duration and internal running gaps, including returns, continuation Plays, and linked enforcement. After the action ends, the awarded Possession Team receives any running gap before the next action. Kickoff and Onside Kick action time always belongs to the receiving Team, including successful kicking-Team recoveries. Ordinary kickoff Play possession identifies the receiver; onside-kick Play possession identifies the kicker, so its opponent receives the time.

For example, a 5-second turnover action, a 5-second running gap, and the opponent's 25-second action give the starter 5 seconds and its opponent 30. If the second Play instead enforces the first action's flag, all 35 seconds remain with the original action. An 8-second turnover split into a 5-second Play and a 3-second copied continuation contributes 8 seconds in total. A stopped overtime ending at 401 with an initial Clock of 407 contributes its observed 6 seconds; the remaining 401 seconds are not played.

Closing-sequence fixtures can omit earlier Game time. Possession totals cover their recorded timeline and observed expiry gaps, not an assumed full regulation length. Missing Periods and time before the first supplied state add no possession time.

## Team scoring metrics

Let `score(team, state)` select `home_score` for the home Team or `away_score` for the away Team. State order is Play identity, including final marker 999; it is independent of input array order and Clock value.

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `points` | `points` | Not stored | `score(team, final_state)` |
| `points_q1` | `pointsQ1` | Not stored | Q1 ending boundary score minus Q1 first-state score; zero if Q1 is absent |
| `points_q2` | `pointsQ2` | Not stored | Q2 ending boundary score minus Q2 first-state score; zero if Q2 is absent |
| `points_q3` | `pointsQ3` | Not stored | Q3 ending boundary score minus Q3 first-state score; zero if Q3 is absent |
| `points_q4` | `pointsQ4` | Not stored | Q4 ending boundary score minus Q4 first-state score; zero if Q4 is absent |
| `points_ot` | `pointsOt` | Not stored | OT ending boundary score minus OT first-state score; zero if OT is absent |

A Period's ending boundary is the first recorded state in the next observed Period, or the final Game State when no later Period occurs. An expiring touchdown's untimed Conversion remains in its touchdown's Period, so its points belong to that Period. A stopped overtime ending uses its final score without assuming the remaining Clock ran out.

Exception for valid closing-sequence examples: existing fixture builders can represent only the end of a Game with an initial score already accumulated. Final points include that baseline; Period differences report only changes visible in the supplied sequence. Do not invent scoring in absent Periods or require the Period sum to equal final points for those examples. For a full Game starting at 0–0, the Period sums reconcile with final points.

## Rank Metrics

A Rank Metric ranks a League's Teams each Week on one tracked metric, summed over each Team's Games through that Week. Its Allowed twin sums the same metric from the opponents' Team Game Stats in those Games. Each has a cumulative total and a per-Game average (total ÷ Games played, unrounded), each ranked separately. Rank 1 is the best Team; tied Teams share a rank and the next rank is skipped (1, 2, 2, 4). A Team on bye keeps its previous values and is still ranked. A Week is ranked once it and every earlier Week have all their Scheduled Games stored. The [Rank Metrics spec](../../.scratch/done/rank-metrics/spec.md) records the decisions; `RANK_METRICS` in `src/rank-metrics.ts` is the implemented list.

| Rank Metric | Team Game Stats source | Own: rank 1 | Allowed: rank 1 |
| --- | --- | --- | --- |
| `points` | `points` | most | fewest |
| `total_yards` | `total_yards` | most | fewest |
| `pass_yards` | `pass_yards`: gross; sack yards are not subtracted, unlike `net_pass_yards` | most | fewest |
| `sacked_yards` | `sacked_yards`: yards the Team's passers lost to sacks | fewest | most |
| `rush_yards` | `rush_yards` | most | fewest |
| `pass_attempts` | `pass_attempts` | most | fewest |
| `rush_attempts` | `rush_attempts` | most | fewest |
| `pass_touchdowns` | `pass_touchdowns` | most | fewest |
| `rush_touchdowns` | `rush_touchdowns` | most | fewest |
| `pass_two_point_conversions` | `pass_two_point_conversions` | most | fewest |
| `rush_two_point_conversions` | `rush_two_point_conversions` | most | fewest |
| `pick_sixes_thrown` | `pick_sixes_thrown` | fewest | most |
| `offensive_fumble_returns` | `offensive_fumble_returns` | most | fewest |
| `offensive_fumble_return_yards` | `offensive_fumble_return_yards` | most | fewest |
| `offensive_fumble_return_touchdowns` | `offensive_fumble_return_touchdowns` | most | fewest |
| `pass_touchdowns_40_plus` | `pass_touchdowns_40_plus` | most | fewest |
| `rush_touchdowns_40_plus` | `rush_touchdowns_40_plus` | most | fewest |
| `first_downs` | `first_downs` | most | fewest |
| `third_down_conversions` | `third_down_conversions` | most | fewest |
| `interceptions_thrown` | `interceptions_thrown` | fewest | most |
| `fumbles_lost` | `fumbles_lost` | fewest | most |
| `sacks` | `sacks`, made by the Team's defense | most | fewest |
| `penalties` | `penalties` | fewest | most |
| `penalty_yards` | `penalty_yards` | fewest | most |
| `time_of_possession` | `time_of_possession`, in seconds | most | fewest |
| `return_yards` | `kick_return_yards + punt_return_yards` | most | fewest |
| `defense_touchdowns` | Kick, punt, interception, fumble, and field-goal return touchdowns | most | fewest |
| `two_point_conversions_made` | `two_point_made` | most | fewest |
| `field_goals_attempted` | `fg_attempts_*`, summed over the six distance groups | most | fewest |
| `field_goals_made` | `fg_made_*`, summed over the six distance groups | most | fewest |

- `defense_touchdowns` also counts the special-teams return touchdowns (kick, punt, and field goal). The NFL calls this total "non-offensive touchdowns"; the operator chose the shorter name.
- Net passing yards have no Rank Metric: they are `pass_yards` minus `sacked_yards`, for totals and per-Game averages alike.
- Attempts rank by volume, most first.
- Ratios (completion percentage, third-down percentage, yards per play) are not ranked: a cumulative total does not fit a ratio.

### Team Record

`fact_team_rank_metrics` also holds the Team Record through each Week: `games_won`, `games_lost`, and `games_tied`, which add up to `games_played`. A Game is won by the Team with more points (NFL Rulebook 11-1-1) and tied when both Teams have the same. A Team on bye keeps its record. The Allowed table has no record.

### Division and Conference ranks

`fact_team_rank_metrics` ranks every Team each Week within its Division (`division_rank`, 1–4) and its Conference (`conference_rank`, 1–16). No two Teams share a place. Each rank orders its group by these steps, each deciding only the Teams the previous steps left tied:

1. Win percentage, `(games_won + games_tied / 2) / games_played`, highest first. A Team with no Games played ranks last.
2. Point differential per Game, highest first.
3. Points scored per Game, highest first.
4. Head-to-head: win percentage in Games through the Week against the Teams still tied with it in the same group; a Team that has met none of them counts as .500. One comparison, no restart.
5. A fixed draw: the MD5 of `league_id|season_id|week|team_id`, lowest first. MD5 is a fixed algorithm, so recalculation reproduces it on any DuckDB version.

`conference_rank` is in seeding order: the four Division leaders (`division_rank` 1) take places 1–4, ordered among themselves, and the other Teams take places 5–16, ordered among themselves. This simplifies the NFL tie-breaking procedures on purpose (operator decision, 2026-12-09): there are no common-games, strength-of-victory, or strength-of-schedule steps, and no league-wide 1–32 rank. The [Team standings spec](../../.scratch/done/team-standings/spec.md) records the decisions.

## Execution and verification

The TypeScript entry point is `calculateGameStats`. The [Player SQL query](../../sql/stats/calculate-player-game-stats.sql) and [Team SQL query](../../sql/stats/calculate-team-game-stats.sql) are complete standalone SELECTs that calculate rows from source tables, independently of stored summary rows. They embed their required intermediate calculations in WITH clauses and require no helper views or other installed calculation objects. They do not call TypeScript or automatically materialize statistics. The [SQL usage guide](../../sql/README.md) links eight smaller runnable examples for offense, returns, kicking, accepted penalties, defense, scoring, advancement, and possession time, and explains execution and regeneration. The [completed-Game tests](../../test/game-stats.test.ts), [offensive tests](../../test/offensive-game-stats.test.ts), [return tests](../../test/return-game-stats.test.ts), [kicking tests](../../test/kicking-game-stats.test.ts), [penalty tests](../../test/penalty-game-stats.test.ts), [defense tests](../../test/defense-game-stats.test.ts), [advancement tests](../../test/advancement-game-stats.test.ts), and [possession tests](../../test/possession-game-stats.test.ts) compare expected results, execute SQL against in-memory DuckDB, and verify JSON and stored-row round trips. The [standalone SQL tests](../../test/standalone-sql-schema.test.ts) check the actual application schema and verify repeated query/example execution leaves source rows and database objects unchanged. The [generated inventory](GAME-STATS-INVENTORY.md) indexes every metric and its verification family; generation checks require a reference entry for each catalog metric. Structural stored-summary validation is independent of calculation. The comprehensive database audit selects a calculator explicitly and compares formulas through the same completed-Game result contract. Representation generation and calculation generation run separately, and the representation remains usable with the current calculator unavailable. The stored-database audit permits Games without materialized summaries; if any summary exists for a Game, it requires both complete result sets to match their source Game and roster records.

## Appendix: Revision History

| Version | Date | Summary of Changes |
| --- | --- | --- |
| 0.26 | 2026/12/16 | Sideline Stats replace Snap Counts and add Player First Downs and Fourth Down Conversions by rushing, passing, and receiving. |
| 0.25 | 2026/12/15 | Measure misses and blocks from the recorded kick spot. |
| 0.24 | 2026/12/15 | Score direct dropback fumbles as sacks with the self-recovery exception. |
| 0.23 | 2026/12/14 | Credit blocked punts and field goals to the blocker and defending Team. Add blocked extra points. |
| 0.22 | 2026/12/14 | Split long field goals and add conversion, pick six, recovery and long Touchdown metrics. |
| 0.21 | 2026/12/11 | Snaps come from Snap Counts, which every Game carries; games played is 1 exactly when snaps are above 0. |
| 0.20 | 2026/12/09 | Add Division and Conference ranks and their ranking order. |
| 0.19 | 2026/12/09 | Add the Team Record to `fact_team_rank_metrics`. |
| 0.18 | 2026/12/09 | Add the `sacked_yards` Rank Metric; net passing yards stay derived. |
| 0.17 | 2026/12/09 | Add Rank Metrics: the 21 tracked metrics, their sources, and their rank directions, own and Allowed. |
| 0.16 | 2026/12/04 | Rename foul category and foul type to Foul Name, the glossary term. |
| 0.15 | 2026/12/03 | Credit the named opponent on `playerOutbounds` with a tackle, replacing `tackleOutbounds`; safeties follow only `tackleInbounds`. |
| 0.14 | 2026/12/03 | Make penalties Team-only metrics; remove Player penalty properties, unassigned Team properties, and reachability evidence. A Player named on an accepted foul still counts as playing. |
| 0.13 | 2026/12/03 | Remove blocked-kick recovery and return credit and `unassigned_safeties`; blocked kicks end the action. |
| 0.12 | 2026/12/03 | Separate representation generation, structural validation, and explicit calculation auditing without changing metric formulas. |
| 0.11 | 2026/12/03 | Generate unassigned metric reachability evidence from the catalog and verify it with validated completed-Game witnesses. |
| 0.10 | 2026/12/03 | Document standalone WITH-based Player/Team calculations, eight runnable examples, and schema/source immutability verification without changing formulas. |
| 0.9 | 2026/12/02 | Retain only unassigned penalties, penalty yards, and safeties; remove unreachable unassigned formulas and longest properties; require named recoverers. |
| 0.8 | 2026/12/02 | Add accepted penalties, defense, advancement and efficiency, Drives, and observed Clock accounting; document first-match attribution and final-tackler safety credit. |
| 0.4 | 2026/12/02 | Implement field-goal bands, extra points, kickoffs, onside kicks, punting, combined fair catches, and final-award inside-20 rules. |
| 0.3 | 2026/12/02 | Implement five return families, recovery and turnover attribution, return counts and touchdowns, signed longest values, and explicit unassigned Team properties. |
| 0.2 | 2026/12/02 | Implement offensive and ball-security formulas, explicit unassigned credit, signed longest, recovery-family rules, and derived Team metrics. |
| 0.1 | 2026/12/02 | Define the shared statistical contract and ticket 01 roster, participation, and scoring formulas with TypeScript and SQL evidence. |
