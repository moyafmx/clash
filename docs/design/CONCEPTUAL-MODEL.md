# Clash conceptual model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.42        | Draft  | 2026/12/14   |

This initial model describes the record of a football game. It uses the language in the [Clash glossary](../../GLOSSARY.md). Play Type scripts and Rulebook behavior are outside this model.

## Season and League design

- The 32 Teams are shared across all Seasons and Leagues.
- A Season defines its available Players and their starting Teams and Base Ratings. A Player has identity within a Season. A later Season may have a different version of the same NFL Player, and Clash requires no persistent identity linking the versions.
- A Season defines its schedule through Scheduled Games. Each Scheduled Game belongs to one Season and provides the Week, home Team, and away Team. A Team has at most one Scheduled Game in a Week.
- Each League starts and ends in exactly one Season. A Season can supply the same Players and schedule to multiple Leagues. Future changes to Player state during simulation belong to that League. Each Player stays on the Team assigned by the Season for the duration of the League.
- A Game belongs to one League and comes from a Scheduled Game in that League’s Season. Plays, Events, Game States, Player Game Stats, and Team Game Stats belong to that Game.

A League has at most one Game per Scheduled Game. The schedule provides upcoming matchups, and a Game is created when simulation starts. Retrying a failed simulation uses the same Game identity. A League’s starting Player data and schedule stay stable once the League starts. Retained test Games follow the same relationships, including when a custom Season’s schedule has only one matchup.

See [ADR-0005](../adr/0005-leagues-simulate-one-season.md) for the scope of a League.

## Entities and identity

Each Team, Season, League, Player, Scheduled Game, Game, Play, Event, Game State, Player Injury, Player Game Stats, and Team Game Stats has its own identity. Correcting its details does not make it a different entity. This model does not prescribe an ID format or storage scheme.

| Entity | Attributes and references |
|---|---|
| **Team** | `teamId`; `teamCode`; `teamName`; `region`; its Conference and Division, following the NFL's alignment for every Season. |
| **Season** | `seasonId`. |
| **League** | `leagueId`; `seasonId` of its Season. |
| **Player** | `playerId` within its Season; `playerName`; `teamId` of the current Team; Detailed Position, which determines Player Position and Player Unit; age; Base Ratings. Every Player starts the Season healthy. |
| **Scheduled Game** | `scheduledGameId` within its Season; Week and two participating Teams. |
| **Game** | `gameId`; a League and a Scheduled Game in that League’s Season. |
| **Play** | Composite identity `(gameId, playId)`; optional `driveNumber` grouping and `playOrder` within the group; `playType`; `playDurationSeconds`; `clockRunStopAfterPlay` (running, stopped, or expired); Possession Team; optional Main Player, Related Player and its Team, and Yard Gain. |
| **Event** | Composite identity `(gameId, playId, eventId)`; `eventName`; `eventOrder` in its Play; optional `eventDetails` qualifier; `isRecorded` result status. Possession Team; optional Main Player, Related Player and its Team, and Event Yards; Play Start and Play End markers. |
| **Player Injury** | Composite identity: its Game and Play (one Injury per Play); the injured Player and his Team; injury type, matching the Play's injury Event; first Week (the Game's), last Week out, and total Weeks out. Only simulated Games have them. |
| **Game State** | Composite identity: its Game and Play (or the reserved final-state marker); state sequence matching the Play number; home and away Teams, scores, possession, down, Yards To Down, Yards To Goal, Period, remaining Clock seconds and running/stopped/expired status, and timeouts. |

Player Game Stats identifies one Player's summary in one completed Game by that Game and Player. Team Game Stats identifies one Team's summary in one completed Game by that Game and Team. Statistical formulas belong to the separate [Metric Reference](METRIC-REFERENCE.md); the [logical model](LOGICAL-DATA-MODEL.md) defines the currently implemented properties.

A Rank Metric identifies one Team's standing in one tracked metric by its League, Week, and Team, with an Allowed twin for the same metric of the Team's opponents. It holds the Team's Games played through that Week, the metric's cumulative total and per-Game average, and the Team's rank among the League's Teams by each. It is derived from Team Game Stats and exists only for a Week whose Scheduled Games, and every earlier Week's, are all stored. A Team on bye that Week keeps its previous values and is still ranked. The Team's own row also holds its Team Record and its Division Rank and Conference Rank, with no two Teams sharing a place.

Game State repeats its Game's home and away Team references to be self-contained. Its identity is `(gameId, playId)`; ordinary Play numbers are 1–998, and 999 identifies the final state without an associated Play. Its separate sequence matches the Play number, including the final marker.

Properties that express the same domain concept use the same name across entities, including references and repeated attributes such as `possessionTeamId`. Different concepts use distinct names.

A Team has two identifiers, `teamId` and `teamCode`; each is unique and never changes, including when its NFL Franchise relocates. Other entities refer to a Team by its `teamId`.

A Team's `teamName` excludes its geographic `region`. Every Team has a nonblank `teamName` and `region`, with surrounding whitespace removed. Team names are unique without regard to capitalization; multiple Teams may share a region. Neither field has a specified maximum length.

A Season modeled after an NFL Season is named by that season’s starting year. A custom Season is named by a label. Only regular-season Weeks are modeled.

A Play's type classifies its action, effective turnover, penalty, or scoring context. A QB scramble after a dropback is Rush; sacks and own-recovered dropback fumbles remain Pass. An effective interception or lost fumble reclassifies the original action as Interception or Fumble. A subsequent lost fumble during a return starts a separate continuation Fumble Play at the fumble Event. Two Point Conversion retains its conversion classification, terminates an interception as a failed attempt without a defensive return, and excludes fumbles. Play Type is not an entity in this model; generation scripts are maintained and versioned in code.

## Relationships and cardinalities

- In a Season, a Team has zero or more Players in its Team Roster. Each Player belongs to exactly one Team in that Season.
- A Game has exactly two Teams; each Drive is assigned to one of those teams.
- A Team has a bye in a Week when the Season has no Scheduled Game for it.
- A Game has zero or more ordered Plays; each Play belongs to exactly one Game.
- Drive is an optional grouping property of Play, not an entity. Plays in the same Game can share a drive number to form a Drive. Transition Plays belong to no Drive and have no order within a Drive. Play numbers include all Plays and are consecutive from 1 within a Game; Drive numbers count only actual Drives, and Play order is consecutive from 1 within each Drive. All Plays in a Drive have the same starting Possession Team. Continuation Fumble and post-turnover enforcement Plays belong to no Drive; a tack-on Penalty without a turnover stays in the existing Drive and takes the next order.
- A Play has one or more ordered Events; each Event belongs to exactly one Play. Event identity stays stable independently of ordering; IDs may have gaps, while Event order is unique and consecutive from 1 within a Play. Plays and their Events are normally recorded together and cardinality is validated over the complete batch.
- Each Play has exactly one Initial Game State, and each Initial Game State is associated with exactly one Play. It belongs to the same Game as the Play.
- Every Game State belongs to exactly one Game. An incomplete Game has no final Game State; a completed Game has exactly one final Game State. The final Game State has no associated Play.

A completed Game's generated statistical summaries contain one Player Game Stats for every Player in either participating Team Roster, including unavailable and nonparticipating Players, and exactly two Team Game Stats. Each summary belongs to its Game and identifies its Team and opponent. Calculations use the participating Team Rosters for the Game’s Season. Materialized summaries may be absent until calculated; an incomplete Game has none.

The final Game State retains possession and field position, has no Down or Yards To Down, and has an expired Clock with zero seconds remaining except that OT may end with a stopped Clock and time remaining. Its Clock equals the last Play’s ending Clock; completion consumes no additional time. Down and Yards To Down are also absent for Kickoff, Onside Kick, and conversion Plays. Initial Game States have positive Clock time except eligible untimed Conversions and instantaneous Period-closing Clock Plays.

A Play and its Initial Game State are separate records matched by `(gameId, playId)`. Duration cannot exceed the effective starting Clock; consuming all remaining seconds gives expired status, otherwise status is running or stopped. For a copied continuation state, the effective starting Clock is the preceding Play's ending Clock, so copying the snapshot does not restore elapsed time.

## Possession, Players, and distances

A Play records the Team with possession at its start, normally matching its Initial Game State. A continuation Fumble after an Interception has its own Initial Game State identity but copies the Interception's state values. Its Play possession still identifies the returning Team; the copied state is not a mid-action snapshot. An Event records possession immediately before that Event. Both possession references identify one of the Game's Teams. Game State, Play, and Event use the shared name `possessionTeamId`.

A Play or Event has zero, one, or two associated Players. The Main Player belongs to its Possession Team. A Related Player can be recorded independently of a Main Player and belongs to either participating Team. When both Players are recorded, they are distinct. Its Team is recorded with the reference. Player membership uses the current Team Roster, as elsewhere in this model.

For an interception Event, possession still identifies the passing Team, the Main Player is the QB, and the Related Player is the interceptor. In Interception, a possession-change Event precedes the return, which identifies the intercepting Team as possessing and the interceptor as Main Player. Two Point Conversion instead ends with its failed-result Event and no possession change or return. Participant assignments are defined in the Play Type tables; the process for selecting Players remains deferred.

Play Yard Gain and Event Yards describe distinct concepts. Event Yards measures distance attributed to an action in its Possession Team's direction; on an incomplete pass it instead measures intended throw depth. Rush, Pass, Interception, and Fumble Play Yard Gain records net movement in the starting Possession Team's direction, including direct dropback fumble loss and signed own-team recovery movement. Kneels lose one or two yards. A good Field Goal records NFL kick distance; Penalty Play Yard Gain records actual enforced yards, or zero for offsetting. Other Field Goal outcomes and kick or conversion Play Types have null Play Yard Gain. See the [Play Type design](./PLAY-TYPES.md) for distances, participants, and permitted sequences.

A Tackle Assist records one additional opposing tackler immediately before a named tackle. Own-team recovery refers to the Team that committed the immediately preceding fumble and may include forward or backward movement after securing the ball, even after a second fumble. Self-recovery continues the original category. Offensive teammate recovery starts an Offensive Fumble Return. Recoveries during returns retain the return category. The [Metric Reference](METRIC-REFERENCE.md) defines credit, including recovery after sacks. Two Point Conversion has no fumbles, so own-team recovery never applies to it.

The Rulebook determines resulting Game State, including awarded field position. Recorded Play movement is not constrained to equal the change in Game State field position; penalties can affect the award.

Every Play has exactly one Play Start marker on its first Event and exactly one Play End marker on its last Event. A single-Event Play has both markers. The first Event's Possession Team matches the Play's. All bookkeeping Events continue to belong to a Play.

## Drive boundaries

Kickoff and Onside Kick are Transition Plays outside all Drives. A Kickoff starts with receiving-team possession and retains receiving-team control. Onside Kick starts with kicking-team possession, retained on success and changed to the receiving Team on failure. The next scrimmage Play starts a new Drive assigned to the Team with possession, regardless of which Team possessed before the transition.

The kick is a separate Event that can record the kicker as Related Player with no Main Player. For a Kickoff followed by a touchback, the kickoff Event starts the Play and the touchback Event ends it; both can record the kicker as Related Player with no Main Player. Both Events retain receiving-team possession.

For a Drive Play that changes possession, the Play belongs to the Drive of the Team that possessed the ball when it began; continuation Fumble and post-turnover Penalty Plays remain outside Drives, and the next offensive series starts a new Drive. A conversion after a touchdown by that Drive's Team stays with the touchdown group. A conversion after a transition-play touchdown or defending-Team return touchdown is a Transition Play outside Drives. The return touchdown itself remains in the original Play's Drive. [ADR-0003](../adr/0003-transition-plays-outside-drives.md) records the grouping decision.

## Penalties and effective outcomes

A flag records the foul at its actual position, including around historical possession changes. A named fouler identifies the Team; an unnamed Team foul uses an explicit offensive or defensive Foul Name. Main Player always belongs to the Event or Play Possession Team. Offsetting Plays have two flags, one on each Team, and identify both foulers when known.

Acceptance records its enforcement basis and actual yards; decline and offsetting record the outcome without yards. Individual outcomes do not link to flags. At most two flags and one acceptance apply across an original action and its following enforcement Play together; decline precedes acceptance when both occur.

Recorded status separates action history from results that count. A cancelled scoring or possession-change Event stays in history without awarding points or effective possession. Accepted enforcement can cancel selected Events in its own Play or the immediately preceding action Play; offsetting can cancel Events in its own Play. Flags and outcomes always count. Cancellation alone does not undo elapsed time.

A penalty cancelling an interception or lost fumble leaves one Penalty Play because no effective possession change remains. A turnover that stands has separate penalty enforcement. A run that stands followed by tack-on enforcement also has two Plays. When the flag occurred during the preserved action, it stays there; enforcement may therefore begin a following Penalty Play without another flag. The last outcome is Play End of its containing Play, unless an injury follows it.

An injury Event names the injured Player: the Main Player when his Team has possession before the Event, else the Related Player. It follows the last outcome of the action's final Play and is that Play's Play End. The Rulebook ignores it.

## Kicking eligibility

For Punt, Field Goal, Extra Point, Kickoff, and Onside Kick, the kicking Player may have Detailed Position K or P, without injury or roster-shortage conditions. Both retain Player Position K and Player Unit kicking. Kicker and punter in participant tables describe the action performed. Punt still requires the kicking Player to receive the snap; Field Goal and Extra Point retain their holder and same-Team OL snapper rules.

## Clock between Plays

Clock means the Game Clock, never the Play Clock or a real-life clock. A Clock Play can account for the running Clock time between an action and a Clock transition. The Rulebook determines the end-of-Play Clock and Clock Status from the Initial Game State, Duration, and Events. The next Play has its own Initial Game State; a separate end-of-Play Game State is not recorded. A continuation Fumble after Interception copies the original Initial Game State under its separate identity, so ordinary between-Play Clock and possession equality cannot be inferred at that copied boundary. The game-clock time that runs between Plays can be derived from the calculated end clock and the next initial clock, accounting for period changes. This does not measure real-world elapsed time.


Every Conversion is untimed and records zero game-clock seconds. With positive time remaining, its Initial Game State and after-Play Clock status are stopped, preserving the same time. At zero, both are expired. An expired Clock has no time remaining but may still permit a required Conversion.

A zero-clock Conversion immediately follows its Team's touchdown that consumed the Period's remaining time. It remains in the touchdown's Period, including OT, before the Rulebook advances the Period or completes the Game. A Conversion cannot be deferred into the next Period. After an expiring touchdown, a required Conversion occurs before Period closure. If a final Conversion is omitted, the Clock Play can close the Game immediately. Other Plays require positive initial Clock time.

The Rulebook decides whether the Game ends after the touchdown or a Conversion is required. It omits a final Conversion whenever the Conversion cannot affect the outcome, including an already-determined win or a deficit of at least three. Record validation does not infer complete overtime outcomes from scores alone. A Game has at most one OT Period: once OT starts, subsequent Game States remain in OT and its Clock cannot reset. A final OT Game State may retain positive Clock time with stopped status, matching the last Play’s ending Clock. Other Periods retain zero/expired final Clocks.

## Clock Plays

One Clock Play records one Clock transition, with ordered Events and its own Initial Game State. Its Duration includes any running Clock time between the preceding action and the transition. It belongs to a Drive when the same offensive series continues. A Team Timeout identifies the Team charged and retains the actual Possession Team.

## Appendix: Revision History

| Version | Date       | Summary of Changes                                           |
| ------- | ---------- | ------------------------------------------------------------ |
| 0.42 | 2026/12/14 | Distinguish teammate returns on offense from self-recoveries. |
| 0.41 | 2026/12/09 | Rank Metric holds the Team Record, Division Rank, and Conference Rank. |
| 0.40 | 2026/12/09 | A Team belongs to a Conference and a Division. |
| 0.39 | 2026/12/09 | Add Rank Metric: a Team's Week-by-Week standing in a tracked Team Game Stats metric, own and Allowed. |
| 0.38 | 2026/12/09 | Drop the Season-start injury status: every Player starts the Season healthy. Add Player Injury. |
| 0.37 | 2026/12/09 | An injury Event follows the last outcome and names the injured Player. |
| 0.36 | 2026/12/07 | Offsetting always has its two flags. |
| 0.35 | 2026/12/06 | Say Conversion instead of Try. |
| 0.34 | 2026/12/05 | Record Clock transitions as standalone Plays with their own Initial Game States. |
| 0.33 | 2026/12/04 | Rename foul category and foul type to Foul Name, the glossary term. |
| 0.32 | 2026/12/03 | Integrate Season and League into the entity identities and relationships. |
| 0.31 | 2026/12/03 | Define fixed Team assignments, Game retry identity, and first implementation scope. |
| 0.30 | 2026/12/03 | Define Game creation, one Game per League and Scheduled Game, stable starting data, and test Games. |
| 0.29 | 2026/12/03 | Record the agreed Season, League, Player, and Scheduled Game relationships. |
| 0.28 | 2026/12/03 | End blocked punts and Field Goals at the block. |
| 0.27 | 2026/12/03 | Exclude fumbles from Two Point Conversion. |
| 0.26 | 2026/12/02 | Classify recovery statistics by continuing action family and link offensive summary rules. |
| 0.25 | 2026/12/02 | Add completed-Game Player and Team statistical summary identity, roster coverage, and the separate Metric Reference. |
| 0.24 | 2026/12/02 | Allow accurate stopped OT completion Clocks and constrain Games to one OT Period. |
| 0.23 | 2026/12/02 | Clarify continuous elapsed Clock time across copied continuation snapshots. |
| 0.22 | 2026/12/01 | Add penalty and turnover Play representation, cancellation, split continuations, and copied-state/Drive rules. |
| 0.21 | 2026/12/01 | Allow signed movement after own-team fumble recovery while preserving ending and goal-line rules. |
| 0.20 | 2026/12/01 | Allow both kicking specialists and represent untimed Conversions at Period expiry. |
| 0.19 | 2026/12/01 | Separate Event Yards, add Tackle Assist, and record incomplete depth, kneel losses, and own-recovery advances. |
| 0.18    | 2026/11/30 | Confirm defensive-score conversions outside Drives and reconcile all eight Play Types, Yard Gain conventions, and participant rules. |
| 0.17    | 2026/11/30 | Place conversions after transition-play touchdowns outside Drives and identify defensive-score conversion grouping as open. |
| 0.16    | 2026/11/30 | Place Kickoff and Onside Kick outside Drives as Transition Plays and start Drives on subsequent scrimmage Plays. |
| 0.15    | 2026/11/30 | Classify Plays by actual original action, including scrambles as Rush, independently of later returns. |
| 0.14    | 2026/11/30 | Define Rush net Play Yard Gain and link the developing Play Type design. |
| 0.13    | 2026/11/28 | Rename Main Player, allow Related Player without Main Player, and record kickoff separately from its outcome. |
| 0.12    | 2026/11/28 | Add Play and Event possession, optional Players and Yard Gain, Event boundary markers, and shared concept naming. |
| 0.11    | 2026/11/28 | Define core Event identity, Event Name, and ordering independently of identity. |
| 0.10    | 2026/11/27 | Define core Play identity and fields; replace Drive entity with Play grouping. |
| 0.9     | 2026/11/27 | Define composite Game State identity, self-contained fields, and final-state semantics. |
| 0.8     | 2026/11/26 | Game gets a Season and a Week; a Team plays at most one Game per Week. |
| 0.7     | 2026/11/26 | Add Player and its relationship to Team. |
| 0.6     | 2026/11/25 | Rename Simulated Team to Team and SimGame to Game; Team gets `teamId` and `teamCode`, and references use `teamId`. |
| 0.5     | 2026/11/25 | Use a repo-relative link to the glossary. |
| 0.4     | 2026/11/25 | Clarify Team name uniqueness by lowercase comparison. |
| 0.3     | 2026/11/25 | Give entity properties distinct names. |
| 0.2     | 2026/11/25 | Add Simulated Team name and geographic region. |
| 0.1     | 2026/11/24 | Definition of initial entities: SimGame, Drive, Play, Event, Game State. |
|         |            |                                                              |
|         |            |                                                              |

