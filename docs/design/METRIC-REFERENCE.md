# Clash Metric Reference

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.4 | Draft | 2026/12/02 |

This reference owns calculation formulas for Player Game Stats and Team Game Stats. Entity identity and relationships belong to the [conceptual model](CONCEPTUAL-MODEL.md); property names, storage, and constraints belong to the [logical model](LOGICAL-DATA-MODEL.md). Terms follow the [glossary](../../GLOSSARY.md).

## Implemented coverage

Tickets 01–04 implement roster coverage, identity, provisional participation, Team scores, offensive production, ball security, returns, kicking, punting, and fair catches. Defense, penalties, advancement, Drives, and possession time will be added with their approved tickets. Their planned formulas are in the [feature specification](../../.scratch/game-stats/spec.md). Unimplemented metrics are not stored as placeholder zero columns.

## Inputs and row coverage

Calculations take one Game, its validated Plays, Events, and Game States, and current Player records. A completed Game has exactly one final Game State, identified by Play marker 999, with no associated Play. Completion is not inferred from Clock reaching zero; overtime can end with a stopped Clock and time remaining.

The TypeScript calculator requires a completed Game and uses the existing whole-Game validator. SQL queries operate on validated stored records and select Games with a final Game State. Uncompleted Games produce no SQL summaries. Calculations do not simulate missing action or generate Game States.

Produce one Player summary per Player in either participating Team Roster, including injured Players and Players with no credited statistics, and exactly two Team summaries. Ignore Players belonging to other Teams. Use current membership, assumed unchanged throughout a Season; historical rosters are out of scope. Recalculation over identical Game and roster inputs is deterministic. Result order is Player identity for Player rows and home then away for Team rows; SQL additionally orders Games by identity.

## Shared statistical rules

These rules govern later metric additions as well as the implemented slice.

### Recorded action and conversions

Only Recorded Events contribute action statistics. Cancellation does not erase elapsed Clock time for possession-time accounting. Extra Point and Two Point Conversion action contributes only to kicking and team two-point columns, plus accepted penalties. Game scores always come from Game States, including conversion points.

### Assigned and unassigned Team credit

For a shared additive metric `x`, Team `x` equals the sum of its Player `x` values plus explicit `unassigned_x`. Attribute credit to Players where records identify them; retain the rest as Team credit. Unassigned yardage retains its sign. Use zero for no unassigned additive credit. Never create an artificial Player or count assigned credit twice.

Team-only metrics such as points do not need unassigned counterparts: they have no Player counterpart. Ticket 01 therefore introduces no unassigned metric columns.

### Longest statistics

A Player longest is the maximum of that Player's credited signed distance within each qualifying continuing action across the completed Game. Combine continuing own-Team recovery movement within an action. A passing candidate includes the full credited passing distance across its receivers. Use zero only when there are no qualifying actions; exclusively negative actions retain a negative maximum.

Team longest takes the maximum among qualifying Player actions and unassigned qualifying action distances. Ignore Players with no qualifying action. An explicit `unassigned_*_long` is null when no unassigned qualifying action exists, otherwise its signed maximum, including zero. A Team with no qualifying action has longest zero.

### Movement families

Use passing, rushing, receiving, and returns. Own-Team recovery continues the original family until opponent possession. A completed passing action credits the carrier's movement as receiving and the same movement to its original passer as passing. Recovery continuation adds no attempt or reception. Opponent recovery movement belongs to fumble returns. Blocked-kick kicking-Team advances, post-sack own-Team recovery movement, and direct dropback fumbles follow the agreed rushing rules. Detailed executable formulas arrive with their implementing tickets; do not invent movement absent from Events.

## Identifying properties

| Property in SQL and JSON | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `game_id` | `gameId` | Input Game identity | Input Game identity |
| `week` | `week` | Input Game Week | Input Game Week |
| `player_id` | `playerId` | Roster Player identity | Not applicable |
| `team_id` | `teamId` | Player's current Team | One of the Game's two Teams |
| `opponent_team_id` | `opponentTeamId` | The other participating Team | The other participating Team |

## Participation metrics

| Metric | TypeScript property | Player formula | Team formula |
| --- | --- | --- | --- |
| `games_played` | `gamesPlayed` | 1 if any implemented counted numeric Player metric is nonzero; otherwise 0. Exclude identity and Week, this proxy itself, and pending snaps | Not stored |
| `snaps` | `snaps` | null pending Players on Field | Not stored |

The contribution proxy includes all implemented Player metrics, including negative yardage and longest values. Numeric identity metadata never constitutes participation. A zero-net recovery contribution without any other statistic can still yield zero. The proxy remains provisional; later metric slices must include their new counted metrics in both implementations.

Future TODO: once Players on Field exists, replace the contribution proxy with participation in at least one Play and calculate snaps from actual snap participation. Cancelled action and Plays consuming no Clock time can still establish participation. Implementing this mechanism is out of scope here.

## Offensive production and ball security

All formulas below use Recorded Events outside Extra Point and Two Point Conversion Plays. Main and Related identify the named Player roles on the Event. Keep Event Yards signed except sack yards, which negate the recorded loss. Bookkeeping Events do not interrupt action-family continuity.

For every shared additive metric, the Team formula is the sum of Player credit plus its explicit `unassigned_` counterpart. The Team retains credit even when Player identity is absent; unassigned additive credit defaults to zero. Team receiving and target columns are omitted, because receiving production reconciles with passing production when assigned and unassigned credit are both included. Counted principal actors are required by the current offensive Event grammar, so valid current examples generally have zero unassigned offensive credit; these explicit properties still preserve the agreed attribution contract. Missing intended receivers on incompletions receive no invented Player credit.

| Player metric | Player formula | Team formula |
| --- | --- | --- |
| `pass_attempts` | Count `passComplete`, `passIncomplete`, and `interception`, Main | Assigned sum + `unassigned_pass_attempts` |
| `pass_completions` | Count `passComplete`, Main | Assigned sum + `unassigned_pass_completions` |
| `pass_yards` | Completion Event Yards, Main, plus continuing own-Team recovery movement credited to the original passer | Assigned sum + `unassigned_pass_yards` |
| `pass_touchdowns` | Receiving-family touchdowns credited to the original passer, including teammate recovery scorers | Assigned sum + `unassigned_pass_touchdowns` |
| `interceptions_thrown` | Count `interception`, Main; its Event Yards are not passing yards | Assigned sum + `unassigned_interceptions_thrown` |
| `pass_long` | Maximum full credited passing distance in one completion action across the Game | Maximum qualifying assigned and `unassigned_pass_long` distances |
| `sacked` | Count `sack`, Main | Assigned sum + `unassigned_sacked` |
| `sacked_yards` | Sum negative Event Yards negated on `sack`, Main; sack-fumble loss is counted once | Assigned sum + `unassigned_sacked_yards` |
| `targets` | Count `passComplete` and `passIncomplete`, Related; interceptions are excluded | Not stored |
| `receptions` | Count `passComplete`, Related | Not stored |
| `receiving_yards` | Completion Event Yards, Related, plus continuing own-Team recovery movement for its carrier | Not stored |
| `receiving_touchdowns` | Count touchdowns scored by the Player in the continuing receiving family | Not stored |
| `receiving_long` | Maximum sum of the Player's receiving-family movement in one action across the Game | Not stored |
| `rush_attempts` | Count `run` and `kneel`, Main, plus a direct dropback fumble without a sack. Recovery advances add no attempt | Assigned sum + `unassigned_rush_attempts` |
| `rush_yards` | Run/kneel Event Yards, Main, plus direct dropback-fumble loss, plus rushing-family recovery movement for its carrier | Assigned sum + `unassigned_rush_yards` |
| `rush_touchdowns` | Count touchdowns scored by the Player in the continuing rushing family | Assigned sum + `unassigned_rush_touchdowns` |
| `rush_long` | Maximum sum of the Player's rushing-family movement in one action across the Game | Maximum qualifying assigned and `unassigned_rush_long` distances |
| `fumbles` | Count `fumble`, Main, including fumbles during returns | Assigned sum + `unassigned_fumbles` |
| `fumbles_lost` | Count effective Fumble Plays, credited to the Play's Main Player, including return continuations and unrecovered offensive-fumble touchbacks | Assigned sum + `unassigned_fumbles_lost` |

### Recovery attribution and exceptions

- Own-Team recovery after a completion continues receiving credit for its carrier and passing credit for the original passer. A teammate can receive yards and a receiving touchdown without a reception or target. Self-recovery uses the same rule.
- Own-Team recovery after a run continues rushing credit for the carrier. Add no rushing attempt.
- A direct dropback fumble without a sack records its signed loss as rushing yards and one rushing attempt. Subsequent own-Team recovery movement remains rushing. Do not invent a sack.
- A recorded sack keeps its sack and sack yards. Subsequent own-Team recovery movement is rushing without an attempt; its touchdown is rushing.
- Opponent possession ends offensive-family credit. Returning or later recovering the ball does not restart the original offense's family, even if that Team regains possession. Return movement is excluded from offensive yards; ball-security counts still apply.
- Kicking-Team advances after blocked kicks belong to rushing without an attempt, but count only actual recorded movement. Current own-kick recovery records end without advance yardage; negative punt travel before a block is never rushing yardage. This calculation does not broaden the valid Event grammar.
- A qualifying zero-yard action can supply a zero longest candidate. A roster row with no action cannot override a negative longest. Nullable unassigned longest distinguishes absence from zero.
- Incomplete intended depth is not passing or receiving yardage. Cancelled Events and conversion action contribute none of these metrics, regardless of their historical Event names or recorded intended distances.

### Derived Team metrics

| Metric | Formula | Unassigned property |
| --- | --- | --- |
| `net_pass_yards` | `pass_yards - sacked_yards` | None; derived from full Team totals |
| `total_yards` | `net_pass_yards + rush_yards` | None; derived from full Team totals |
| `turnovers` | `interceptions_thrown + fumbles_lost` | None; derived from full Team totals |

Recovery movement is already included in its family; never add it twice to total yards. Blocked-kick kicking-Team rushing advances are included, while opponent returns are excluded. Turnovers on downs are not part of `turnovers`.

## Returns

Only Recorded return action outside conversions counts. The initiating return Event starts the statistical action and names its first carrier as Main Player. A zero-yard recorded return is still an action. An own-Team recovery continues that action and category, crediting its Related Player's signed movement without another return count. An effective opponent possession change ends the category; an explicit subsequent `fumbleReturn` starts a fumble-return action. Stored continuation Plays preserve those possession boundaries rather than inventing an additional return for the previous carrier.

For each shared additive return metric `x`, Team `x` is assigned Player credit plus explicit `unassigned_x`. Every return property listed below is shared with the Team. Each longest uses the maximum of qualifying credited Player and unassigned action distances, with null `unassigned_*_long` when no unassigned action exists. Current return grammar requires named carriers, so these examples retain zero unassigned sums and null unassigned longest values.

| Metric | Player formula | Team formula |
| --- | --- | --- |
| `kick_returns` | Count `kickoffReturn` and `onsideKickReturn`, Main | Assigned sum + `unassigned_kick_returns` |
| `kick_return_yards` | Sum kick-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned sum + `unassigned_kick_return_yards` |
| `kick_return_touchdowns` | Count touchdowns scored by the Player in the continuing kick-return category | Assigned sum + `unassigned_kick_return_touchdowns` |
| `kick_return_long` | Maximum of the Player's signed movement in one kick-return action across the Game | Maximum qualifying assigned and `unassigned_kick_return_long` distances |
| `punt_returns` | Count `puntReturn`, Main, including opponent blocked-punt returns | Assigned sum + `unassigned_punt_returns` |
| `punt_return_yards` | Sum punt-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned sum + `unassigned_punt_return_yards` |
| `punt_return_touchdowns` | Count touchdowns scored by the Player in the continuing punt-return category | Assigned sum + `unassigned_punt_return_touchdowns` |
| `punt_return_long` | Maximum of the Player's signed movement in one punt-return action across the Game | Maximum qualifying assigned and `unassigned_punt_return_long` distances |
| `interception_return_yards` | Sum `interceptionReturn` Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned sum + `unassigned_interception_return_yards` |
| `interception_return_touchdowns` | Count touchdowns scored by the Player in the continuing interception-return category | Assigned sum + `unassigned_interception_return_touchdowns` |
| `interception_return_long` | Maximum of the Player's signed movement in one interception-return action across the Game | Maximum qualifying assigned and `unassigned_interception_return_long` distances |
| `fumble_returns` | Count `fumbleReturn`, Main; recovery without a return action adds no count | Assigned sum + `unassigned_fumble_returns` |
| `fumble_return_yards` | Sum fumble-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned sum + `unassigned_fumble_return_yards` |
| `fumble_return_touchdowns` | Count touchdowns scored by the Player in the continuing fumble-return category | Assigned sum + `unassigned_fumble_return_touchdowns` |
| `fumble_return_long` | Maximum of the Player's signed movement in one fumble-return action across the Game | Maximum qualifying assigned and `unassigned_fumble_return_long` distances |
| `field_goal_returns` | Count `fieldGoalReturn`, Main, whether blocked or an unblocked miss | Assigned sum + `unassigned_field_goal_returns` |
| `field_goal_return_yards` | Sum field-goal-return Event Yards, Main, plus continuing own-Team recovery movement for its carrier | Assigned sum + `unassigned_field_goal_return_yards` |
| `field_goal_return_touchdowns` | Count touchdowns scored by the Player in the continuing field-goal-return category | Assigned sum + `unassigned_field_goal_return_touchdowns` |
| `field_goal_return_long` | Maximum of the Player's signed movement in one field-goal-return action across the Game | Maximum qualifying assigned and `unassigned_field_goal_return_long` distances |

### Return exceptions and worked examples

- A Player returns 20 yards, fumbles, recovers, and gains another 5: one return, 25 yards, longest 25. If a teammate gains the last 5, their line has no additional return, 5 yards, and longest 5; the first carrier retains 20 yards and longest 20. Team longest follows the agreed maximum of Player values rather than combining different carriers.
- A 20-yard interception return followed by a teammate's 35-yard recovery touchdown gives Team 55 return yards and longest 35. The teammate receives the return touchdown; neither receives a rushing or receiving touchdown.
- A returner losing a fumble starts a continuation Fumble Play. A subsequent opponent `fumbleReturn` credits the new Team and family. It does not extend the former interception, kick, punt, or field-goal return. Even if the original offense regains the ball, this movement remains returns.
- A recovery followed by a playerless ending without a return Event earns no return count. Kickoff touchbacks and punt fair catches likewise add no return. A recorded zero-yard return still counts where a return-count property exists.
- Interception returns have the three specified movement/scoring properties; there is no separate `interception_returns` column. The defensive `interceptions` count belongs to its later ticket. A zero-yard interception return alone can therefore leave provisional games played at zero until defensive metrics are implemented.
- Onside-kick returns share kickoff-return properties. Their Event grammar excludes fumbles; this feature does not broaden that grammar. Own-Team recovery rules apply where the underlying Play Type supports them.
- Fair catches and kicking totals have their own formulas below. Accepted conversion penalties remain for the penalty ticket. No return statistics come from Extra Point or Two Point Conversion action.
- Opponent blocked-punt returns count as punt returns. Blocked and unblocked missed field goals share field-goal-return properties. Kicking-Team recovery without a recorded advance creates no return movement, and kick-travel distance is never used as return yards.

## Kicking, punting, and fair catches

Only Recorded Events count. Kicking credit identifies the kicker rather than the returner: field-goal, extra-point, and punt Events use Main Player; kickoff and onside-kick Events use Related Player. An ordinary kickoff's possessing Team is the receiver, so kicker and Team kicking credit belong to its opponent. Onside-kick initial possession already identifies the kicking Team. Fair catches credit Main Player and that Player's Team. Extra Point kicking counts, while ordinary conversion action remains excluded from other categories.

Every metric below is shared with the Team. Additive Team totals equal summed Player credit plus explicit `unassigned_` credit. Both longest metrics have nullable unassigned counterparts and use qualifying maxima rather than sums.

### Field-goal distance

For a made field goal, use actual recorded Play `yardGain`. For misses and blocks, use Initial Game State `yardsToGoal + 17`. Apply this distance consistently to the attempt and made bands. This is an intentional fixed estimate where attempted distance is absent, not a new attempted-distance record. A recorded 47-yard make belongs in 40–49 even if its initial position would yield a different estimate.

| Metric | Player formula | Team formula |
| --- | --- | --- |
| `fg_attempts_0_19` | Count `fieldGoalKick`, Main, with distance in 0–19 | Assigned sum + `unassigned_fg_attempts_0_19` |
| `fg_made_0_19` | Count `fieldGoalKick`, Main, with distance in 0–19 and a Recorded `fieldGoalGood` in that Play | Assigned sum + `unassigned_fg_made_0_19` |
| `fg_attempts_20_29` | Count `fieldGoalKick`, Main, with distance in 20–29 | Assigned sum + `unassigned_fg_attempts_20_29` |
| `fg_made_20_29` | Count `fieldGoalKick`, Main, with distance in 20–29 and a Recorded `fieldGoalGood` in that Play | Assigned sum + `unassigned_fg_made_20_29` |
| `fg_attempts_30_39` | Count `fieldGoalKick`, Main, with distance in 30–39 | Assigned sum + `unassigned_fg_attempts_30_39` |
| `fg_made_30_39` | Count `fieldGoalKick`, Main, with distance in 30–39 and a Recorded `fieldGoalGood` in that Play | Assigned sum + `unassigned_fg_made_30_39` |
| `fg_attempts_40_49` | Count `fieldGoalKick`, Main, with distance in 40–49 | Assigned sum + `unassigned_fg_attempts_40_49` |
| `fg_made_40_49` | Count `fieldGoalKick`, Main, with distance in 40–49 and a Recorded `fieldGoalGood` in that Play | Assigned sum + `unassigned_fg_made_40_49` |
| `fg_attempts_50_plus` | Count `fieldGoalKick`, Main, with distance in 50+ | Assigned sum + `unassigned_fg_attempts_50_plus` |
| `fg_made_50_plus` | Count `fieldGoalKick`, Main, with distance in 50+ and a Recorded `fieldGoalGood` in that Play | Assigned sum + `unassigned_fg_made_50_plus` |
| `fg_blocked` | Count `fieldGoalKick`, Main, in a Play with Recorded `fieldGoalBlocked` | Assigned sum + `unassigned_fg_blocked` |
| `fg_long` | Maximum actual distance of a made field goal across the Game; 0 when none | Maximum qualifying assigned and `unassigned_fg_long` distances |
| `xp_attempts` | Count `extraPointKick`, Main | Assigned sum + `unassigned_xp_attempts` |
| `xp_made` | Count `extraPointGood`, Main | Assigned sum + `unassigned_xp_made` |
| `kickoffs` | Count `kickoff`, Related | Assigned sum + `unassigned_kickoffs` |
| `kickoff_yards` | Sum negated `kickoff` Event Yards, Related | Assigned sum + `unassigned_kickoff_yards` |
| `kickoff_touchbacks` | Count the Player's kickoff Events whose action has a Recorded touchback | Assigned sum + `unassigned_kickoff_touchbacks` |
| `onside_kicks` | Count `onsideKick`, Related | Assigned sum + `unassigned_onside_kicks` |
| `onside_kicks_recovered` | Count the Player's onside-kick Events with Recorded `onsideKickSuccessful` | Assigned sum + `unassigned_onside_kicks_recovered` |
| `punts` | Count `punt`, Main, including blocked kicks | Assigned sum + `unassigned_punts` |
| `punt_yards` | Sum signed `punt` Event Yards, Main; blocked kick travel stays signed | Assigned sum + `unassigned_punt_yards` |
| `punt_long` | Maximum signed punt distance across the Game; 0 only when none | Maximum qualifying assigned and `unassigned_punt_long` distances |
| `punts_inside_20` | Count the Player's qualifying punts by the final-award rule below | Assigned sum + `unassigned_punts_inside_20` |
| `punt_touchbacks` | Count the Player's punts whose complete action has a Recorded touchback | Assigned sum + `unassigned_punt_touchbacks` |
| `punts_blocked` | Count the Player's punts with Recorded `puntBlocked` | Assigned sum + `unassigned_punts_blocked` |
| `fair_catches` | Count `fairCatch`, Main, on punts and kickoffs; add no return count | Assigned sum + `unassigned_fair_catches` |

### Inside-20 and other exceptions

A punt is inside the 20 when its receiving Team is awarded possession inside its own 20 after the complete action. Use that awarded Game State's `yardsToGoal > 80`. Exactly 80 is the 20-yard line and does not count. Include return movement, recoveries, continuation Fumble Plays, and linked penalty enforcement. Exclude blocked punts, touchbacks, and outcomes awarding possession to the kicking Team, regardless of spot.

Linked enforcement is a following Penalty Play without its own flag, using the preceding action's flag. A following independent foul with its own flag starts a separate action and does not change the earlier punt's statistical award. Thus a punt awarding the receiving Team its own 20, followed by linked enforcement to its own 15, counts inside-20; a separate false start moving it to the same 15 does not. Recorded boundaries are validated before calculation.

- Field-goal longest is a direct maximum of made distances, never a sum and never the unsuccessful-attempt estimate. Two makes of 47 and 35 produce longest 47.
- Punt longest follows signed Event movement. A Game with only a recorded blocked punt of −7 has longest −7; unused roster rows cannot override it with zero.
- Blocked punts count for the named punter in Clash, with their recorded signed distance. These are explicit Event-based formulas rather than an attempt to reproduce every NFL exception.
- A missed or blocked extra point still counts as an attempt; only `extraPointGood` counts as made.
- Fair catches combine kickoff and punt catches. Recovery without a return Event, touchbacks, and fair catches do not create a return count.
- Cancellation removes kicking action credit but does not erase elapsed Clock time. Kicking metrics add no offensive movement, and points still come from Game States.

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

## Execution and verification

The TypeScript entry point is `calculateGameStats`. The [Player SQL query](../../database/calculate-player-game-stats.sql) and [Team SQL query](../../database/calculate-team-game-stats.sql) calculate rows from source tables, independently of stored summary rows. They do not call TypeScript. The [completed-Game tests](../../test/game-stats.test.ts), [offensive tests](../../test/offensive-game-stats.test.ts), [return tests](../../test/return-game-stats.test.ts), and [kicking tests](../../test/kicking-game-stats.test.ts) compare expected results, execute SQL against in-memory DuckDB, and verify JSON and stored-row round trips. The stored-database audit permits Games without materialized summaries; if any summary exists for a Game, it requires both complete result sets to match their source Game and roster records.

## Appendix: Revision History

| Version | Date | Summary of Changes |
| --- | --- | --- |
| 0.4 | 2026/12/02 | Implement field-goal bands, extra points, kickoffs, onside kicks, punting, combined fair catches, and final-award inside-20 rules. |
| 0.3 | 2026/12/02 | Implement five return families, recovery and turnover attribution, return counts and touchdowns, signed longest values, and explicit unassigned Team properties. |
| 0.2 | 2026/12/02 | Implement offensive and ball-security formulas, explicit unassigned credit, signed longest, recovery-family rules, and derived Team metrics. |
| 0.1 | 2026/12/02 | Define the shared statistical contract and ticket 01 roster, participation, and scoring formulas with TypeScript and SQL evidence. |
