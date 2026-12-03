# Player and Team game statistics

Status: resolved

## Problem Statement

Clash records Game action but has no completed-Game Player and Team statistical summaries. Consumers need reproducible stat lines, formulas that explain them, and equivalent calculations in TypeScript and SQL. Existing Events intentionally simplify football, so mechanically adopting NFL accounting would introduce unsupported distinctions.

## Solution

Add PlayerGameStats and TeamGameStats for completed Games. Include every Player in the participating Team Rosters, exactly two Team summaries, and explicit unassigned Team credit. Use the agreed four movement families and simple attribution rules. Deliver a separate Metric Reference, consistent TypeScript/SQL/JSON data structures, executable TypeScript and SQL calculations, and tests, all under source control.

## User Stories

1. As a statistics consumer, I want a stat line for every Player in both Team Rosters, so that inactive and nonparticipating Players remain visible.
2. As a statistics consumer, I want exactly two Team summaries per completed Game, so that both opponents can be compared.
3. As a statistics consumer, I want Game, Week, Team, opponent, and Player identification, so that each stat line has an unambiguous context.
4. As a statistics consumer, I want summaries only for completed Games, so that partial results are not presented as final.
5. As a statistics consumer, I want passing attempts, completions, yards, touchdowns, interceptions thrown, and sacks suffered, so that passing performance is measurable.
6. As a statistics consumer, I want targets, receptions, receiving yards, and receiving touchdowns, so that receiving performance is measurable.
7. As a statistics consumer, I want rushing attempts, yards, and touchdowns, so that rushing performance is measurable.
8. As a statistics consumer, I want recovery movement to retain its continuing action family, so that movement stays in passing, rushing, receiving, or returns.
9. As a statistics consumer, I want dropback-fumble and sack-recovery movement to follow the agreed rushing rules, so that recorded losses and advances are accounted for.
10. As a statistics consumer, I want kickoff, punt, interception, fumble, and field-goal return statistics, so that all supported return movement is visible.
11. As a statistics consumer, I want one attempt for the initiating return and none for recovery continuations, so that returns are not counted twice.
12. As a statistics consumer, I want touchdowns to retain the continuing action family, so that self- and teammate recoveries produce consistent scoring credit.
13. As a statistics consumer, I want Game-level longest statistics including negative results, so that longest values reflect actual qualifying actions.
14. As a statistics consumer, I want fumbles, lost fumbles, and recoveries, so that ball security is measurable.
15. As a statistics consumer, I want field goal attempts and makes by distance band, so that kicking performance can be compared by distance.
16. As a statistics consumer, I want actual successful field-goal distances and the agreed estimate for unsuccessful attempts, so that existing records suffice for distance statistics.
17. As a statistics consumer, I want extra point, kickoff, onside kick, and punting statistics, so that special-teams performance is visible.
18. As a statistics consumer, I want combined fair catches and the agreed final-position inside-20 rule, so that kick outcomes follow consistent definitions.
19. As a statistics consumer, I want tackles, assisted tackles, tackles for loss, sacks, forced fumbles, interceptions, and safeties, so that defensive contributions are measurable.
20. As a statistics consumer, I want accepted penalty counts and yards with deterministic first-matching-flag attribution, so that ambiguous named fouls still reconcile.
21. As a statistics consumer, I want explicit unassigned Team properties, so that Team contributions without Player attribution remain visible.
22. As a statistics consumer, I want Team totals equal assigned plus unassigned credit, so that statistical reconciliation is explainable.
23. As a statistics consumer, I want final and per-Period points, so that Game scoring is summarized accurately.
24. As a statistics consumer, I want Drives, starting positions, and full Clock-based possession time, so that offensive opportunities and time can be compared.
25. As a statistics consumer, I want first downs by family and third- and fourth-down efficiency, so that offensive advancement is measurable.
26. As a statistics consumer, I want touchdown and Period-ending first downs and the agreed offensive-replay exclusion, so that edge cases follow explicit rules.
27. As a statistics consumer, I want net passing yards, total yards, turnovers, and team two-point results, so that Team outcomes are summarized consistently.
28. As a statistics consumer, I want cancelled actions excluded and conversions restricted to agreed categories, so that discarded action does not inflate totals.
29. As a statistics consumer, I want provisional games played and null snaps clearly documented, so that participation limitations remain visible until Players on Field exists.
30. As a developer, I want a separate complete Metric Reference with exceptions, so that every formula has a reviewable definition.
31. As a developer, I want equivalent executable TypeScript and SQL calculations, so that both representations produce the same results.
32. As a developer, I want consistent TypeScript, SQL, and JSON data structures, so that results survive storage and interchange.
33. As a maintainer, I want deterministic recomputation verified against independently expected results, so that matching implementations cannot silently share an unchecked mistake.
34. As a maintainer, I want passing repository checks and committed deliverables, so that the feature is reproducible and reviewable under source control.

## Implementation Decisions

- Extend the domain model, row parsing/serialization, relational schema, and JSON representations with PlayerGameStats and TeamGameStats, keyed by Game and Player or Game and Team.
- Build a completed-Game statistics boundary taking the Game, its Plays, Events, Game States, and current roster records and returning both complete result sets. Reuse existing whole-Game validation rather than inventing a second definition of valid completed records.
- Provide executable SQL queries over the stored records with the same statistical contract as the TypeScript calculator. SQL calculations must not merely call TypeScript or copy precomputed results.
- Keep formulas and intentional exceptions in a separate Metric Reference. Domain documents link to it and retain their existing conceptual and structural responsibilities.
- Use current Team membership, assumed unchanged throughout a Season. Do not add historical roster storage.
- Derive continuing statistical actions across stored turnover, continuation, and enforcement boundaries. Respect the existing ADR separating those record boundaries from offensive Drives; do not invent mid-action Game States.
- Apply every shared additive Team metric as Player totals plus explicit unassigned credit. Preserve nullable unassigned longest values and include unassigned qualifying actions in Team maximums.
- Replace earlier blanket recovery-as-rushing interpretations with the agreed family-continuation rules. Preserve recorded Event meaning and do not infer movement from kick-travel yards.
- Keep pending participation fields provisional until Players on Field is implemented.
- Implement in complete, independently verifiable metric slices; each slice includes formulas, structures, both calculations, examples, and tests.

## Testing Decisions

- Primary behavioral seam: validated completed-Game records and rosters in, PlayerGameStats and TeamGameStats rows out. Test the same contract through the TypeScript calculator and SQL queries executed against real in-memory DuckDB.
- Construct valid completed Games with the existing shared fixture builders and whole-Game validation. Prior art is the existing completed-record acceptance tests, JSON/database round-trip tests, and Play Type storage examples.
- Assert independently specified expected metric values as well as TypeScript/SQL equality; parity alone is insufficient. Test externally visible results rather than private helpers, implementation order, or snapshots generated by the calculator itself.
- Verify the result rows through real JSON and DuckDB storage and row parsing, including keys, signed values, nulls, explicit unassigned fields, zero-stat roster lines, and exactly two Team rows.
- Exercise recovery families, continuation boundaries, conversions, cancelled action, negative-only longest values, absent Player attribution, distance bands, penalties, first downs, replayed downs, Period transitions, overtime, and possession time.
- Run the full project check, rebuild the local database when required by schema/seed changes, and validate that rebuilt database. Distinguish loaded seed data from generated example records and report persistent example results only after querying them.
- Testing-seam review: the proposed single completed-Game result contract and real storage round trips are presented with the ticket breakdown for user confirmation before ticket publication.

## Out of scope

- Statistics that need Player participation, other than the pending `snaps` column: games started, minutes on the field, blocking and coverage.
- Player credit for two-point conversions (team columns only).
- Season or career aggregation: season totals are sums over PlayerGameStats and TeamGameStats rows.
- Historical roster records. Assume Team Rosters remain unchanged throughout a Season and use current Team membership.


## Further Notes

### Required deliverables

- A separate Metric Reference document at `docs/design/METRIC-REFERENCE.md`, with a definition and calculation formula for every Player and Team metric, including explicit unassigned properties, longest statistics, and Team-only metrics. Document applicable exclusions, exceptions, attribution rules, provisional behavior, and intentional differences from NFL conventions. Link shared rules rather than leaving individual formulas incomplete.
- Consistent data structures and constraints in TypeScript, SQL schema, and JSON representations, with corresponding glossary, conceptual-model, and logical-model updates. The Metric Reference owns calculation rules; domain documents retain their established responsibilities and link to it.
- Executable calculation implementations in both TypeScript code and SQL queries. Both implementations cover all metrics in the Metric Reference and produce equivalent PlayerGameStats and TeamGameStats results from equivalent inputs.
- Tests for the calculations and data structures, including TypeScript/SQL parity over shared completed-Game examples, explicit unassigned credit, and documented exceptions. Use `test/support/game-fixtures.ts` for completed-Game records.
- A passing full project test suite and required repository checks, including documentation and database validation. Rebuild the local database when schema or seed changes require it under repository instructions.
- All reference documentation, data structures, JSON representations, TypeScript calculations, SQL queries, tests, and required ticket updates tracked and committed in Git under repository policies. Generated local database files are not a substitute for tracked schema, queries, and examples.

The user confirmed alignment on this complete deliverable set. This specification does not itself complete implementation.


## Statistical conventions

Calculate Player and Team statistics from Clash's existing Events, Plays, and Game States. These records intentionally simplify football. The [NFL Guide for Statisticians](https://www.nflgsis.com/gsis/documentation/stadiumguides/guide_for_statisticians.pdf) guides interpretation but is not a standard this feature must reproduce. The proposed formulas below remain subject to correction during alignment. Surface discrepancies between familiar statistics and available records for a decision one at a time. Adding supporting records or changing Event semantics requires an explicit decision.

Movement statistics use four families: passing, rushing, receiving, and returns. Do not introduce a separate other-movement family. Own-Team recovery during offensive action retains its originating family, as defined below. Own-Team recovery during returns retains the originating return category. Opponent-recovery movement belongs to fumble returns. Touchdowns after own-Team recovery retain the continuing family, as defined below.

Confirmed exceptions are the provisional `games_played` proxy and pending `snaps`. Conversion action contributes only to kicking and team two-point statistics. Accepted penalties during conversions still count.


## Rows and keys

| Entity | Key | Identifying columns | Row coverage |
|---|---|---|---|
| PlayerGameStats | (`game_id`, `player_id`) | `game_id`, `week`, `player_id`, `team_id`, `opponent_team_id` | Every Player in either Team Roster, including unavailable Players, Players who never participated, and all-zero lines. Use current Team membership, assumed unchanged throughout a Season |
| TeamGameStats | (`game_id`, `team_id`) | `game_id`, `week`, `team_id`, `opponent_team_id` | Exactly two rows per Game |

`week` repeats the Game's week for convenience. `team_id` is the Player's Team for that Game. Rows exist only for completed Games (Games with a final Game State).

## Derivation rules

These apply to every calculation below.

- **Recorded Events only.** Only Recorded Events (`is_recorded` = TRUE) count. Cancelled Events contribute no action statistics. Elapsed Clock time still contributes to time of possession.
- **Conversions.** Extra Point and Two Point Conversion Plays contribute only to kicking and team two-point columns, plus accepted penalties. Exclude their ordinary passing, receiving, rushing, ball-security, return, and defensive action from all other columns. Excluding conversions does not make every remaining Play a scrimmage Play.
- **Scorer.** The scorer of a touchdown is the Main Player of the Recorded `touchdown` Event.
- **Signs.** Event Yards keep their sign. A loss reduces a yards total. Kickoff Event Yards point toward the receiving Team's own goal, so kickoff distance is `-event_yards`.
- **Longest.** Each Player longest column is the maximum credited distance for one qualifying action across the completed Game. Within an action, sum that Player's signed movement in the relevant family, including continuing own-Team recoveries. Passing long includes the full credited passing distance across receivers in that action. Use 0 only if there are no qualifying actions. An exclusively negative set retains its negative maximum. Team longest is the maximum of Player values only among Players with qualifying actions in that category. Ignore all-zero nonparticipant rows. Use 0 only when the Team has no qualifying action; exclusively negative qualifying actions retain their negative maximum. Actions spanning continuation Plays must be grouped by their continuing statistical family rather than only by Play identity.
- **Own-Team recovery during offensive action.** Before an opponent gains possession, recovery movement continues the original rushing or passing/receiving family. For rushing action, credit Recorded `fumbleRecovered` Event Yards to its Related Player as rushing yards, without another rushing attempt. For a completed pass, credit that movement to its Related Player as receiving yards without another reception, and add the same yards to the original passer's passing yards. Apply the same rule to self-recoveries and teammate recoveries. Preserve signed yardage. Opponent recoveries begin fumble returns. Touchdowns after own-Team recovery retain the continuing family, as defined below. This replaces the conflicting blanket recovery-as-rushing rule in `.scratch/penalties/spec.md` and the logical model after alignment.

- **Dropback fumble without a sack.** When a Recorded dropback leads directly to a fumble without a Recorded sack, credit the quarterback with one rushing attempt and the fumble's signed movement as rushing yards. Own-Team recovery movement continues as rushing without another attempt. Credit no sack unless a Recorded sack Event exists.
- **Own-Team recovery after a sack.** Retain the Recorded sack and sack yards. Credit subsequent own-Team recovery movement as rushing yards to its carrier, without a rushing attempt. A touchdown in that continuation is rushing. An opponent recovery instead begins a fumble return.
- **Own-Team recovery during a return.** Before an opponent gains possession, recovery movement continues the original kickoff-, punt-, interception-, fumble-, or field-goal-return category. Credit Recorded recovery movement to its carrier in that category, for both self- and teammate recoveries, without another return attempt.
- **Opponent fumble recovery.** Recorded `fumbleReturn` movement begins the fumble-return category for its Main Player. Subsequent own-Team recovery movement continues that category until the opponent gains possession again. Fumble-return yards never contribute to offensive `total_yards`.
- **Touchdown family.** A touchdown after own-Team recovery retains the continuing rushing, receiving, or return category, including self-recoveries. Credit the scorer without another attempt, reception, or return. A receiving touchdown also credits the original passer with a passing touchdown, even when a teammate of the original receiver scores. Opponent possession starts a new return category. Do not award separate own-recovery touchdowns or credit a scorer in multiple families for one touchdown.
- **Blocked-kick recovery movement.** After a blocked punt or field goal, movement by the kicking Team counts as rushing yards without a rushing attempt. Movement by the opponent counts as punt-return yards for a blocked punt or field-goal-return yards for a blocked field goal. Touchdowns and longest statistics follow the same family. Subsequent own-Team recovery movement retains that family. This is an explicit Clash classification rather than NFL miscellaneous-yardage accounting. Credit one return to the Player starting the recorded opponent return action, including a zero-yard return. A recovery without a return action earns no return count. Continuing own-Team recovery movement adds no return attempt.
- **Field goal returns.** Recorded `fieldGoalReturn` actions use the same field-goal-return statistics whether the kick was blocked or an unblocked miss. Apply the same return count, yards, touchdown, longest, and own-Team recovery rules.
- **Field goal distance.** For a successful field goal, use its actual recorded Play `yardGain`. For a missed or blocked attempt, estimate distance as `yards_to_goal + 17` from the Initial Game State. Use the resulting distance consistently for attempt bands, made bands, and `fg_long`. No supporting attempted-distance record is added.

## PlayerGameStats columns

### Participation

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `games_played` | GP | 1 if the Player played in the Game, else 0. **Provisional:** statistical-contribution proxy; misses participation without a counted stat | 1 if any counted numeric stat other than `games_played` and `snaps` is nonzero, else 0 |
| `snaps` | Snaps | Number of snaps in which the Player was on the field | **Pending:** no calculation until Player participation is recorded. Stored as null |

### Passing

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `pass_attempts` | Att | Forward passes thrown | Count of `passComplete`, `passIncomplete` and `interception` Events where the Player is Main Player |
| `pass_completions` | Cmp | Passes caught by a teammate | Count of `passComplete` Events, Player as Main |
| `pass_yards` | PYds | Yards gained on completions | Sum of `passComplete` Event Yards, Player as Main, plus own-Team recovery movement continuing those completions before any opponent possession |
| `pass_touchdowns` | PTD | Completions that ended in a touchdown by the receiver | Completed passing actions initiated by the Player that end in a receiving-family touchdown before opponent possession, including touchdowns by a teammate after own-Team recovery |
| `interceptions_thrown` | Int | Passes intercepted | Count of `interception` Events, Player as Main |
| `pass_long` | PLng | Longest completion | Longest credited passing action across the Game, including continuing own-Team recoveries |
| `sacked` | Sk | Times sacked | Count of `sack` Events, Player as Main |
| `sacked_yards` | SkYds | Yards lost to sacks, as a positive number | Sum of `-event_yards` of `sack` Events, Player as Main |

### Receiving

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `targets` | Tgt | Completed and incomplete passes thrown to the Player; intercepted passes are not counted | Count of `passComplete` and `passIncomplete` Events, Player as Related |
| `receptions` | Rec | Passes caught | Count of `passComplete` Events, Player as Related |
| `receiving_yards` | RecYds | Yards gained on receptions | Sum of `passComplete` Event Yards, Player as Related, plus own-Team recovery movement continuing a completion, credited to the recovering Player before any opponent possession |
| `receiving_touchdowns` | RecTD | Receptions ending in the Player's touchdown | Touchdowns scored by the Player while continuing a completed passing action before opponent possession, including after own-Team recovery |
| `receiving_long` | RecLng | Longest reception | Longest credited receiving action across the Game, including continuing own-Team recoveries |

### Rushing

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `rush_attempts` | Rush | Carries, including scrambles and kneels | Count of `run` and `kneel` Events, Player as Main, plus one attempt for a Recorded dropback leading directly to a fumble without a sack |
| `rush_yards` | RYds | Yards gained on carries | Sum of `run` and `kneel` Event Yards, Player as Main, plus the signed fumble movement of a direct dropback fumble without a sack, plus kicking-Team movement after blocked kicks, own-Team recovery movement after sacks, and own-Team recovery movement continuing rushing action before any opponent possession, credited to the recovering Player |
| `rush_touchdowns` | RTD | Rushing touchdowns | Touchdowns scored by the Player while continuing rushing action before opponent possession, including after own-Team recovery |
| `rush_long` | RLng | Longest carry | Longest credited rushing action across the Game, including continuing own-Team recoveries |

### Ball security

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `fumbles` | Fmb | Times the Player fumbled | Count of `fumble` Events, Player as Main |
| `fumbles_lost` | FL | Fumbles recovered by the opponent | Count of Fumble Plays with the Player as Main Player |

### Returns

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `kick_returns` | KR | Kickoffs and onside kicks returned | Count of `kickoffReturn` and `onsideKickReturn` Events, Player as Main |
| `kick_return_yards` | KRYds | Yards on kick returns | Sum of those Events' Event Yards, plus own-Team recovery movement continuing those returns before any opponent possession, credited to the recovering Player |
| `kick_return_touchdowns` | KRTD | Kick returns ending in the Player's touchdown | Touchdowns scored by the Player in the continuing kickoff-return category, including after own-Team recovery |
| `kick_return_long` | KRLng | Longest kick return | Longest credited kickoff-return action across the Game, including continuing own-Team recoveries |
| `punt_returns` | PR | Punts returned | Count of `puntReturn` Events, Player as Main, plus recorded opponent blocked-punt return actions started by the Player, including zero-yard returns. Continuing own-Team recoveries add no return count |
| `punt_return_yards` | PRYds | Yards on punt returns | Sum of `puntReturn` Event Yards, plus opponent movement after blocked punts and own-Team recovery movement continuing those returns before any opponent possession, credited to the recovering Player |
| `punt_return_touchdowns` | PRTD | Punt returns ending in the Player's touchdown | Touchdowns scored by the Player in the continuing punt-return category, including after own-Team recovery |
| `punt_return_long` | PRLng | Longest punt return | Longest credited punt-return action across the Game, including continuing own-Team recoveries |
| `fair_catches` | FC | Kicks fair-caught | Count of Recorded `fairCatch` Events on punts and kickoffs, Player as Main. A fair catch adds no return attempt |

### Fumble returns

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `fumble_returns` | FR | Opponent fumble returns started | Count of Recorded fumble-return actions started by the Player, including zero-yard returns. Recoveries without a return action and continuing own-Team recoveries add no return count. Exclude conversions |
| `fumble_return_yards` | FRYds | Yards gained after opponent fumble recoveries | Sum of Recorded `fumbleReturn` Event Yards, Player as Main, plus own-Team recovery movement continuing those returns, credited to its carrier. Exclude conversions |
| `fumble_return_touchdowns` | FRTD | Touchdowns scored on fumble returns | Recorded touchdowns scored by the Player while continuing a fumble return, including after own-Team recovery. Exclude conversions |
| `fumble_return_long` | FRLng | Longest fumble return | Longest credited fumble-return action across the Game, including continuing own-Team recoveries. Use 0 if none |

TeamGameStats sums fumble-return counts, yards, and touchdowns and takes the maximum fumble-return long.

### Field goal returns

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `field_goal_returns` | FGR | Field goal returns started | Count of Recorded `fieldGoalReturn` actions started by the Player, whether blocked or an unblocked miss, including zero-yard returns. Recoveries without a return action and continuing own-Team recoveries add no return count. Exclude conversions |
| `field_goal_return_yards` | FGRYds | Movement returning a field goal by the opponent of the kicking Team, whether blocked or an unblocked miss | Recorded movement credited to the carrier in the field-goal-return family, including continuing own-Team recoveries. Exclude conversions |
| `field_goal_return_touchdowns` | FGRTD | Touchdowns scored on field goal returns | Recorded touchdowns scored by the Player in the continuing field-goal-return family. Exclude conversions |
| `field_goal_return_long` | FGRLng | Longest field goal return across the Game | Longest credited field-goal-return action, including continuing own-Team recoveries. Use 0 if none |

TeamGameStats sums field-goal-return counts, yards, and touchdowns and takes the maximum field-goal-return long.

### Field goals and extra points

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `fg_attempts_0_19` … `fg_attempts_50_plus` | FGA 0-19, 20-29, 30-39, 40-49, 50+ | Field goals attempted, by distance band (5 columns) | Count of `fieldGoalKick` Events, Player as Main, by distance band |
| `fg_made_0_19` … `fg_made_50_plus` | FGM 0-19 … 50+ | Field goals made, by distance band (5 columns) | Same, in Plays with a `fieldGoalGood` Event |
| `fg_blocked` | FGBlk | Field goal attempts blocked | Same, in Plays with a `fieldGoalBlocked` Event |
| `fg_long` | FGLng | Longest field goal made | Maximum distance of made field goals |
| `xp_attempts` | XPA | Extra points attempted | Count of `extraPointKick` Events, Player as Main |
| `xp_made` | XPM | Extra points made | Count of `extraPointGood` Events, Player as Main |

### Kickoffs

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `kickoffs` | KO | Kickoffs | Count of `kickoff` Events, Player as Related |
| `kickoff_yards` | KOYds | Kick distance | Sum of `-event_yards` of those Events |
| `kickoff_touchbacks` | KOTB | Kickoffs ending in a touchback | Those Events in Plays with a `touchback` Event |
| `onside_kicks` | OK | Onside kicks attempted | Count of `onsideKick` Events, Player as Related |
| `onside_kicks_recovered` | OKRec | Onside kicks recovered by the kicking Team | Those Events in Plays with an `onsideKickSuccessful` Event |

### Punting

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `punts` | Punt | Punts | Count of `punt` Events, Player as Main |
| `punt_yards` | PuntYds | Gross punt distance | Sum of `punt` Event Yards |
| `punt_long` | PuntLng | Longest punt | Longest `punt` Event Yards |
| `punts_inside_20` | In20 | Punts ending inside the receiving Team's 20 (after any return), excluding touchbacks | Punts whose complete action ends with possession awarded to the receiving Team inside its own 20, using the resulting Game State after returns, recoveries, and penalty enforcement. Exclude touchbacks, blocked punts, and actions awarding possession to the kicking Team |
| `punt_touchbacks` | PuntTB | Punts ending in a touchback | Punts in Plays with a `touchback` Event |
| `punts_blocked` | PuntBlk | Punts blocked | Punts in Plays with a `puntBlocked` Event |

### Penalties

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `penalties` | Pen | Accepted fouls committed by the Player | Flags naming the Player whose foul was accepted (see "Attributing an accepted foul") |
| `penalty_yards` | PenYds | Yards enforced against the Player's Team for those fouls | Sum of the absolute Event Yards of the matching `penaltyAccepted` Events |

**Attributing an accepted foul.** The Player named in a `flag` Event is its Main or Related Player. A `penaltyAccepted` Event belongs to the flags in its own Play. A Penalty Play that has no flag uses the flags of the previous Play. If one flag matches, it receives the foul. If two flags match (one declined, one accepted), the foul goes to the flag whose Team the enforcement moved backwards. If both flags belong to that Team, credit the first matching flag in Event order. This deterministic fallback keeps the accepted foul and its yards attributed to one Player even though the format does not link the outcome to a specific flag.

### Defense

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `tackles_solo` | Tkl | Tackles made alone | `tackleInbounds`/`tackleOutbounds` Events, Player as Related, not preceded by a `tackleAssist`, plus the named sacker when a sack leads directly to a fumble without a tackle Event. Count a tackle already crediting that sack once. A later tackle after recovery is separate |
| `tackles_assisted` | Ast | Shared tackles | `tackleAssist` Events (Player as Related), plus the named tackle Event that follows a `tackleAssist` (Player as Related) |
| `tackles_for_loss` | TFL | Tackles behind the line of scrimmage | Credit the Related Player of a Recorded `sack` directly, even without a tackle Event. For a negative rush, credit the defender and any assisting defender on the tackle ending that rush. A later recovery or return tackle does not inherit the earlier loss. Exclude conversions |
| `sacks` | Sck | Sacks | Count of `sack` Events, Player as Related |
| `interceptions` | DefInt | Passes intercepted | Count of `interception` Events, Player as Related |
| `interception_return_yards` | IntYds | Yards on interception returns | Sum of `interceptionReturn` Event Yards, Player as Main, plus own-Team recovery movement continuing those returns before any opponent possession, credited to the recovering Player |
| `interception_return_touchdowns` | IntTD | Interception returns ending in the Player's touchdown | Touchdowns scored by the Player in the continuing interception-return category, including after own-Team recovery |
| `interception_return_long` | IntLng | Longest interception return | Longest credited interception-return action across the Game, including continuing own-Team recoveries |
| `forced_fumbles` | FF | Fumbles forced | Count of `fumble` Events, Player as Related |
| `fumble_recoveries` | FR | Fumbles recovered, own or opponent | Count of `fumbleRecovered` and `fumbleLost` Events, Player as Related |
| `safeties` | Sfty | Safeties caused | The final named tackler causing a Recorded safety; an assistant gets assisted-tackle credit but no safety. If no responsible defender is named, credit the Team as unassigned |

## TeamGameStats columns

### Team totals and unassigned credit

For each additive statistic shared by Players and Teams:

`Team total = sum of Player totals for that Team + unassigned Team credit`

Calculate Team credit from Recorded actions and outcomes, including those without a named Player. Assign Player credit where the records identify a Player under the agreed attribution rules. Unassigned credit is the portion attributable to the Team without Player attribution. It may include signed yardage and is not a fictional Player or an additional roster row. Store unassigned credit explicitly in TeamGameStats columns and corresponding properties across all representations. For every shared additive statistic `x` that supports unassigned credit, include `unassigned_x` alongside the full Team total `x`. Its value is 0 when there is no unassigned credit. Do not create a fictional Player row. Never discard a counted action solely because a Player is unnamed, and never add assigned credit twice.

Longest columns use qualifying actions rather than addition. Take the maximum over credited Player action distances and unassigned qualifying action distances, ignoring Players with no qualifying action. Use 0 only if there is no qualifying Team action. Team-only statistics retain their own derivations. For each applicable longest statistic, store an `unassigned_*_long` column and property. Use null when there is no unassigned qualifying action; otherwise store its maximum credited distance, including zero or a negative value. The full Team longest includes both assigned and unassigned qualifying actions.

The shared columns are:

`pass_attempts`, `pass_completions`, `pass_yards`, `pass_touchdowns`, `interceptions_thrown`, `pass_long`, `sacked`, `sacked_yards`, `rush_attempts`, `rush_yards`, `rush_touchdowns`, `rush_long`, `fumbles`, `fumbles_lost`, `kick_returns`, `kick_return_yards`, `kick_return_touchdowns`, `kick_return_long`, `punt_returns`, `punt_return_yards`, `punt_return_touchdowns`, `punt_return_long`, `fair_catches`, all field goal and extra point columns, all kickoff columns, all punting columns, all fumble-return and field-goal-return columns, and all defense columns.

Receiving columns are omitted because they equal the passing columns at team level.

Team `safeties` follows the same assigned-plus-unassigned rule. Calculate credit from Recorded safety outcomes benefiting the Team, excluding conversions. Assign Player credit only to named responsible defenders. An outcome without a named responsible defender contributes unassigned Team credit.

### Team-only stats

| Column | Abbr | Description | Calculation |
|---|---|---|---|
| `points` | Pts | Final score | The Team's score in the final Game State |
| `points_q1` … `points_q4`, `points_ot` | Q1, Q2, Q3, Q4, OT | Points scored in each Period (5 columns) | Team score at the first Game State of the next Period (or the final Game State) minus the score at the first Game State of this Period; 0 for a Period not played |
| `drives` | Dr | Offensive Drives | Count of distinct Drive numbers on Plays where the Team is Possession Team |
| `drive_start_yards` | DrStart | Sum of Drive starting positions, measured from the Team's own goal line (divide by `drives` for the average) | Sum, over the Team's Drives, of `100 - yards_to_goal` from the Initial Game State of the Drive's first Play |
| `time_of_possession` | TOP | Seconds the Team had the ball | Play Duration plus elapsed running Clock between Plays, attributed to the possessing Team. Derive gaps from Game States, count each elapsed interval once, and exclude stopped-Clock time. For a turnover action, attribute all elapsed action time, including returns and continuation Plays, to the Team that started the action. The opponent accrues possession time after that action ends. For Kickoff and Onside Kick actions, always attribute all elapsed action time to the receiving Team, including returns and continuation Plays, regardless of which Team recovers or possesses the kick |
| `first_downs` | 1stD | First downs gained | First-down Plays (defined below) |
| `first_downs_rush` / `first_downs_pass` / `first_downs_penalty` | 1stD Rush / Pass / Pen | First downs gained, split by how they were gained (3 columns) | First downs by credited action family: rushing, passing, or penalty. Use the continuing action rather than the stored Play Type when recoveries or enforcement change that type |
| `third_down_attempts` / `third_down_conversions` | 3rdA / 3rdC | Third-down plays run / converted | Actions starting on down 3 with a credited rushing attempt, pass attempt, or sack; conversions require a rushing or passing first down, including a qualifying touchdown. A first down awarded solely by penalty is not a conversion. If a penalty cancels the action statistics, count no attempt. Preserve an earned conversion when subsequent penalty enforcement retains the action. See down-efficiency rule below |
| `fourth_down_attempts` / `fourth_down_conversions` | 4thA / 4thC | Fourth-down plays run / converted | Same, with down 4 |
| `net_pass_yards` | NetPYds | Passing yards minus sack yards | `pass_yards - sacked_yards` |
| `total_yards` | TotYds | Net offensive yards under Clash's agreed classification | `net_pass_yards + rush_yards`. Own-Team recovery movement continuing offensive action is already included in the passing or rushing totals. Do not add it again. Return movement is excluded. Kicking-Team advances after blocked kicks are included through rushing yards |
| `turnovers` | TO | Possessions lost by interception or fumble | `interceptions_thrown + fumbles_lost` |
| `two_point_attempts` | 2PA | Two-point conversions attempted | Count of Two Point Conversion Plays where the Team is Possession Team |
| `two_point_made` | 2PM | Two-point conversions made | Those with a `twoPointConversionGood` Event |
| `penalties` | Pen | Accepted fouls committed, including unnamed Team fouls | Accepted fouls attributed to the Team: the fouler's Team for a named flag; for an unnamed foul, the Possession Team of the flag for offensive fouls, otherwise its opponent |
| `penalty_yards` | PenYds | Yards enforced against the Team | Sum of absolute `penaltyAccepted` Event Yards for those fouls |

**Down efficiency.** Apply the NFL third- and fourth-down convention to credited action: a rushing attempt, pass attempt, or sack on that down counts as an attempt; a rushing or passing first down counts as a conversion. A penalty-only first down is not a conversion. A cancelled action contributes no attempt or conversion. Clash uses a simpler replay rule: exclude the attempt and conversion whenever accepted offensive enforcement causes the same Team to replay the same down, regardless of enforcement spot. Preserve credited Player yards.

**First down.** An action beginning with a down earns a first down under the following rules. Classify action-earned first downs by the continuing rushing or passing family, including the agreed recovery rules. Penalty-awarded first downs belong to the penalty category. An opponent possession change prevents action-earned first-down credit, even if the original Team later recovers. Count a first down when:
- the next Play's Initial Game State has the same Possession Team and down 1, and that Play belongs to the same Drive; or
- the Team scores a touchdown in its continuing rushing or passing action before any opponent possession, regardless of Yard Gain or Yards To Down. Include own-Team recovery continuations and credit the originating rushing or passing family; or
- a rushing or passing action reaches the line to gain as the Period ends, without losing possession, even if there is no subsequent Play. Determine this from the action's recorded gain and Initial Game State Yards To Down.

Rushing and passing touchdowns count as first downs even when they do not reach the line to gain. Return touchdowns do not count as first downs.

An action-earned rushing or passing first down and a subsequent independently awarded penalty first down both count. Credit each to its own category, including when the penalty is stored as a separate enforcement Play. Do not treat the resulting down-1 state alone as proof that both were earned.


## Acceptance

- A completed Game yields one PlayerGameStats row per Player in the full Team Rosters of both Teams, including unavailable and nonparticipating Players, and exactly two TeamGameStats rows.
- Recomputing from the same Game and roster records always gives the same rows.
- Each Team's `points` equals its score in the final Game State.
- Team pass totals equal Team receiving totals.
- Every shared additive Team statistic equals summed Player credit plus unassigned Team credit. For penalties and penalty yards, unassigned credit consists of accepted unnamed fouls. Ambiguous named fouls are attributed by the first-match rule.
- Cancelled Events contribute no action statistics; their elapsed Clock time remains included in time of possession.
- `snaps` is null in every row.
- Every Player and Team metric has a formula in the separate Metric Reference, including applicable exceptions and exclusions.
- TypeScript calculations and SQL queries produce equivalent rows for the same validated inputs.
- Data structures in TypeScript, SQL, and JSON agree with the logical model.
- The full project test suite and required checks pass.
- All required deliverables and completion updates are tracked and committed in Git.


## Future TODO

- When the Players on Field mechanism is implemented, replace provisional `games_played` with actual participation in at least one Play and calculate `snaps` from participation in snaps. Participation must account for cancelled action and Plays that consume no Clock time. Until then, keep the agreed statistical-contribution proxy for `games_played` and null `snaps`. Implementing Players on Field is outside this feature.

### Alignment record

The interview decisions are settled and incorporated here. The adjacent alignment-history document preserves superseded proposals. All nine implementation tickets are resolved with the completed feature and verification evidence.

- 2026-12-02: Final integration alignment: an assisted safety credits only the final named tackler with a safety; the assistant retains assisted-tackle credit. This preserves one Team safety per scoring outcome and assigned-plus-unassigned reconciliation.

- 2026-12-02: User approved penalty first downs based only on observable enforcement and down/distance resets. Ambiguous unchanged first-and-goal automatic awards remain uncredited; no new Event property is introduced. All 204 tests and required checks pass; user approved commit and push.
