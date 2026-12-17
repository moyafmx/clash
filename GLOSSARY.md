# Glossary - Clash Football Engine

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.35        | Draft  | 2026/12/15   |

Clash is an American football simulation engine that generates game events through weighted random rolls.

## Language

### Naming

The prefix **NFL** identifies a real-life concept. Where a concept has an NFL-prefixed name, its simulated counterpart is unqualified, such as **Team**, **Player**, and **Game**. A qualifier is added only when a future concept needs one to be told apart. Concepts without an NFL-prefixed name also use unqualified names.

### Teams and players

**NFL Franchise**:
An enduring NFL organization whose identity continues as its players and coaches change.

**NFL Team**:
The football participants of an NFL Franchise at a given time, considered collectively.

**NFL Team Roster**:
All NFL Players belonging to an NFL Team.

**Team**:
A team in the simulation that belongs to one NFL Franchise and is named and modeled after an NFL Team. It has a name that excludes its geographic region, and an associated geographic region.
_Avoid_: Simulated Team, SimTeam

**Conference**:
One of the two halves of the League's Teams, AFC and NFC, following the NFL's alignment. Each has four Divisions.

**Division**:
A group of four Teams in one Conference, named East, North, South, or West, following the NFL's alignment.

**Team Roster**:
All Players belonging to a Team; its size is not fixed.
_Avoid_: Simulated Team Roster

**NFL Player**:
A person who plays football for an NFL Team.

**Player**:
The version of an NFL Player available in a particular Season, with that Season’s starting Team and Base Ratings. A Player stays on that Team throughout the League.

**Player Unit**:
A group of Players assigned to offense, defense, or kicking/punting. Each Player belongs to exactly one Player Unit according to their Detailed Position.

**Player Position**:
A simplified designation of a Player's position. Each Player has exactly one Player Position; a long snapper has the Position OL.

**Detailed Position**:
A Player's specific football position. Each Player has exactly one Detailed Position, which determines their Player Position and Player Unit; a long snapper belongs to the kicking/punting unit.

**Player Role**:
An ongoing assignment a Player can have in addition to their Player Position, such as kick returner (KR) or punt returner (PR). A Player can have both return roles, which do not change their Player Unit.

**Player Attributes**:
The properties of a Player, including identity, age, Position, and Base Ratings. Every Player starts the Season healthy.

**Base Ratings**:
The Player Attributes describing a Player's characteristics and abilities, such as height, speed, and tackling.

**Formation**:
The number of on-field Players assigned to positions or position groups for a unit, including in kick Plays. An offense Formation includes exactly one QB, the five offensive linemen, and the other skill positions. Kick Formations are specified separately from offense Formations.

**Players on Field**:
The specific Players participating in a Play as determined by their teams' Formations.

**Depth Chart**:
A Team's order of preference among its available Players at each Player Position and Player Role for one Game, from which its Players on Field are chosen. Injured Players are not on it, including a Player injured during the Game, who leaves it for the rest of the Game. When no healthy Player is left to play quarterback or kick, the injured Player closest to returning stays on it for that role. Any lineman may snap, so an injured lineman never stays on it.

**Depth Position**:
A slot a Depth Chart ranks Players for: a group of Detailed Positions, such as OL for the linemen and the long snapper, or a Player Role such as kick returner (KR).

**Team Ratings**:
A Team's football strengths for one Game, such as passing, rushing, run stopping, and pass coverage, combined from its Players' Base Ratings before the Game.
_Avoid_: Team Composite, Team Profile

**On-Field Ratings**:
The same strengths as Team Ratings, combined for one Play from its Players on Field: the offense's Players for its offensive strengths and the defense's Players for its defensive ones.

### Game and play

**Clock**:
The Game Clock in a Game, never the Play Clock or a real-life clock. An expired Clock has no time remaining, although a required Conversion may still follow; a completed overtime Game may instead retain a stopped Clock with time remaining.

**NFL Game**:
A scheduled contest between two NFL Teams, with an identity that continues before, during, and after play.

**NFL Game Result**:
The final score and outcome of an NFL Game.

**NFL Team Score**:
The points an NFL Team has accumulated in an NFL Game.

**Game**:
A League’s instance of a Scheduled Game, with at most one overtime Period. Its four regulation Periods share one length, 15 minutes unless the simulation chooses otherwise; overtime lasts 10 minutes. It has its own simulation record.
_Avoid_: SimGame, Simulated Game

**NFL Season**:
One year of NFL competition, named by the calendar year in which it starts.

**Season**:
The Player versions and schedule shared by Leagues that simulate the same season. A Season modeled after an NFL Season uses its starting year as its name, and a custom Season uses a label.
_Avoid_: Simulated Season

**League**:
An independent simulation of exactly one Season, with its own Games and Player state.

**Scheduled Game**:
A matchup in a Season’s schedule that specifies the Week and the home and away Teams. Each League can simulate it as its own Game.

**Week**:
A numbered round of a Season's regular season. Each Team has at most one Scheduled Game in a Week and has a bye when it has none.

**Game State**:
The situation in a Game at a point in time, including the teams, score, possession, down, field position, period, clock, timeouts, and whether the Game is complete. It contains the information needed to determine valid Play Types.

Plays start before the Clock runs out, except an Extra Point or Two Point Conversion immediately following a touchdown that consumed the Period's remaining time. Such a conversion remains in the touchdown's Period. A Clock Play may also start at zero to record a Period boundary.

**Rulebook**:
The entity that interprets the Events of a completed on-field action to produce its Play records, the resulting Game State, and the allowed Play Types for the next Play. It interprets Events but never produces them. See the [Rulebook design](docs/design/RULEBOOK.md).

**Play Sheet**:
The entity both Teams use to select the setup for the next Play, its Play Call, using the same selection logic for each Team. For each Play, it selects a valid Play Type as the intended starting action from the perspective of the Team with possession, then chooses each Team's Formation for that action and its Players on Field; the recorded Play Type describes the action or outcome that occurs. Penalty, Interception, and Fumble arise from the action rather than being selected starting actions. Timeout is the only Clock action the Play Sheet can select, and it selects one for either Team, the defending Team included. Selection uses weighted randomness influenced by the Down, Yards To Down, Yards To Goal, both Teams' scores, Period, Clock and its status, both Teams' remaining timeouts, both Teams' Team Ratings, and the Base Ratings of the kicker of the Team with possession. Formation selection depends only on the selected action; Player selection depends only on the Formation, the Depth Chart, Players' attributes and roles, and how much each Player has played so far in the Game. Both selections can use weighted randomness, and an injury can make a Player unavailable.

**Play Call**:
The Play Sheet's selection for one Play: the intended starting Play Type, each Team's Formation, and the Players on Field.

**Action Generator**:
The entity that produces the ordered Events of one completed on-field action, and the Clock time it uses, for a Play Call. It uses weighted randomness influenced by the Players on Field and the Game State, and it produces Events but never interprets them.
_Avoid_: Play Engine, Play Simulator

**Game Recorder**:
The entity that, during a simulated Game, has the Rulebook adjudicate each completed action and keeps the Game's Plays, Events, Game States, Sideline Stats, and injuries.

**Game File**:
One Game's records (its Plays, Events, Game States, Sideline Stats, and injuries) kept together as a single file, from which the Game can be stored or checked again.

**Season Export**:
One League's complete Season kept as a single file: its Teams, Scheduled Games, and Players without Base Ratings, plus, for each Week, the Player Game Stats (which include Sideline Stats) of Players with at least one snap, the Player Injuries in effect, the Team Game Stats, the Rank Metrics and their Allowed twins, and each Game's final score and score by quarter and overtime. A Player Injury is in effect from the Week it happens through the last Week its Player is out. Only Players whose Position is QB, RB, WR, TE, or K appear, in the Players and in each Week; Team Game Stats still count every Player.
_Avoid_: League export, stats dump

**Yards To Down**:
The distance the offense must gain for a first down.

**First Down**:
A new series of Downs earned by the offense. It is a Rushing or Passing First Down when the action earns it: the action scores a touchdown, or the action reaches the line to gain and the new series stands after any foul. When only a defensive foul earns it, it is a Penalty First Down. A Conversion never earns one.

**Player First Down**:
A Rushing or Passing First Down credited to Players: a Rushing First Down to the Player with the rushing attempt, and a Passing First Down to the passer and, as a Receiving First Down, to the receiver. A later ball carrier after a lateral or a recovered fumble earns none. A Penalty First Down is credited to no Player.

**Fourth Down Conversion**:
A Rushing or Passing First Down earned on fourth Down, credited to Players as a Player First Down is.

**Yards To Goal**:
The distance from the ball's current position to the defense's goal line.

**Game Result**:
The final score and outcome of a completed Game.
_Avoid_: Simulated Game Result

**Team Score**:
The points a Team has accumulated in a Game.
_Avoid_: Simulated Team Score

**Drive**:
A numbered grouping of Plays within a Game assigned to one Team, rather than an entity with its own identity. Kickoff, Onside Kick, continuation Fumble, and enforcement Plays after a turnover, after a free kick, or before the free kick that follows a score belong to no Drive. The next offensive series starts a new Drive; a separate tack-on Penalty without a turnover stays in the existing Drive.

**Transition Play**:
A Play that belongs to no Drive, including Kickoff, Onside Kick, a continuation Fumble during a return, penalty enforcement after a turnover, after a free kick, or before the free kick that follows a score, or a conversion after a transition-play or defending-Team return touchdown.

**Play Type**:
A classification of a Play by its action, turnover, penalty, scoring context, or effect on the Clock. An effective interception or lost fumble changes the classification; Two Point Conversion retains its conversion classification regardless of the action used.

The Play Types are Kickoff, Rush, Pass, Punt, Extra Point, Field Goal, Two Point Conversion, Onside Kick, Interception, Fumble, Penalty, and Clock.

**Clock Play**:
A Play of type Clock that records the Events of one Game Clock transition, such as a Period ending, a two-minute warning, or a Timeout. It belongs to a Drive when the same offensive series continues across the transition.

**Conversion**:
An Extra Point or Two Point Conversion attempted by the scoring Team after a touchdown, consuming no game-clock time.
_Avoid_: Try, Tries

**Onside Kick**:
A Play Type for a kick intended for recovery by the kicking Team, governed separately from an ordinary Kickoff.

**Rush**:
A Play Type that includes rushing attempts, QB scrambles after a dropback, and kneels as distinct Event sequences.

**Play**:
A unit of action with a defined start and end and one or more ordered Events, classified by one Play Type.

**Down**:
The value from 1 to 4 that identifies the offense's current attempt to gain a first down.

**Event**:
An action, outcome, or milestone within a Play, including the details needed to interpret what occurred. Every Event belongs to a Play, including bookkeeping Events.

**Possession Team**:
The Team that possesses the ball at the start of a Play or immediately before an Event. After a possession change, subsequent Events use the new Possession Team.

**Main Player**:
An optional Player associated with a Play or Event who belongs to its Possession Team. A Related Player can be recorded without a Main Player.

**Related Player**:
An optional Player associated with a Play or Event who can belong to either participating Team, independently of whether a Main Player is recorded. When both Players are recorded, they are distinct.

**Yard Gain**:
The signed net result of a Play, measured for Rush, Pass, Interception, and Fumble in the starting Possession Team's direction. A Penalty records enforced yards, offsetting records zero, and a good Field Goal records kick distance. Yard Gain is not the sum of the Play's Event Yards.

**Event Yards**:
The signed distance attributed to an Event's action, measured toward its Possession Team's opposing goal line. On an incomplete pass it records intended throw depth from the line of scrimmage rather than ball-carrier movement.

**Play Start**:
The first Event of a Play.

**Play End**:
The last Event of a Play. In a Play with one Event, that Event is both the Play Start and the Play End.

**Kickoff**:
A kick that begins a kickoff Play, recorded as its own Event before the receiving action or outcome. The receiving Team is the Possession Team; the kicker can be recorded as the Related Player with no Main Player.

**Touchback**:
An outcome that awards a Team possession at the field position specified by the Rulebook, including after a kick or a fumble into or through the opponent's end zone.

**Tackle Inbounds**:
An action ending ball-carrier movement inbounds, normally because an opponent brings the carrier down. It also marks specified recoveries without subsequent movement and can precede a scoring or conversion-result outcome.

**Tackle Assist**:
An Event recording a second defender who shared a tackle. It immediately precedes the named tackle that records the other defender and never ends a Play.

**Player Outbounds**:
An action ending ball-carrier movement out of bounds. It names the opponent who forced the carrier out, who receives tackle credit, or no opponent when the carrier stepped out unforced.
_Avoid_: Tackle Outbounds, tackleOutbounds

**Punt Outbounds**:
A punt that goes out of bounds before a return begins. A returner taking the ball out of bounds is Player Outbounds.

**Punt Downed**:
A punt the kicking Team downs in the field of play before a return begins.

**Fair Catch**:
A reception of a kick that ends the Play without a return.

**Touchdown**:
A scoring outcome in which a Player reaches or possesses the ball in the opposing Team's end zone, ending the Play.

**Offensive Fumble Return**:
A Player's recovery of a teammate's fumble on offense before any change of possession. The recovery counts even when the Player gains no yards.

**Offensive Fumble Return Yards**:
The signed yards a Player gains or loses after recovering a teammate's fumble on offense. If the recovery occurs behind the line of scrimmage, gains up to that line reduce the original Player's loss. Only gains beyond that line count as positive return yards.

**Offensive Fumble Return Touchdown**:
A Touchdown scored after recovering a teammate's fumble on offense, including after a sack, before any change of possession. Only the recoverer earns Touchdown credit. A Player who recovers their own fumble continues the original action.

**Pick Six Thrown**:
An interception returned for a Touchdown, charged to the Player who threw the intercepted pass.

**40+ Yard Touchdown**:
A passing, receiving, or rushing Touchdown covering at least 40 yards. Each qualifying score also counts toward the corresponding Touchdown total.

**Safety**:
A scoring outcome that awards points to the opposing Team when the ball carrier is tackled in their own end zone.

**Event Name**:
The name of the action, outcome, or milestone recorded by an Event.

**Event Branch**:
One allowed ordered sequence of Events for a Play Type, which can grow larger when it includes an Interception, a Fumble, or Flags.

**Snap**:
The action that starts a scrimmage attempt. A stored continuation or Penalty Play can begin after the snap and therefore has no Snap Event.

**Snap Count**:
The number of actions played out in a Game, kickoffs and onside kicks included, on which a Player was among the Players on Field. An action stopped by a foul before the snap does not count.
_Avoid_: Player Snap

**Sideline Stats**:
One Player's Snap Count, Player First Downs, and Fourth Down Conversions in one Game, counted while the Game is played rather than read from its Events.


**Foul**:
An infraction of the football rules by a Player or Team.

**Flag**:
An Event representing a Foul committed by a Player or Team, at its position in the action sequence.

**Foul Name**:
The name of the Foul a Flag represents, such as holding or offsides.
_Avoid_: Foul Type, foul type, foul category, FoulType, foulType

**Penalty**:
A Play Type grouping one or more Flags, recording their actual consequence once the other Team has accepted or declined each Foul.

**Interception**:
A Play Type recording an opponent catching a forward pass and the resulting return, retaining the preceding passing action.

**Fumble**:
A Play Type recording a lost fumble and its resulting possession change or touchback. A lost fumble during a return starts a continuation Play; an own-Team recovery alone does not create a Fumble Play.

**Injury**:
A Player getting hurt during a Play, recorded as an Event at the end of that Play with its injury type, such as Knee or Ankle. The injured Player leaves the Game and misses a number of later Weeks, which a bye Week counts toward, unless his Team has no healthy Player left for his role. The Rulebook ignores injuries.

**Player Injury**:
The record of one Injury in a League: the Player, his Team, the injury type, the Week of the Game, and the last Week he is out. A Player is out in the Weeks after the Game through that last Week, which may pass the end of the Season. Every Injury in a simulated Game has one.

**Recorded Event**:
An Event whose result counts toward statistics, score, and effective possession. A cancelled Event remains in the action history but its result does not count, and cancellation alone does not undo elapsed time.

### Game statistics

**Player Game Stats**:
A Player's statistical summary for one completed Game. Every Player in either Team Roster has a summary, including Players who did not participate.

**Defensive Touchdown**:
A Touchdown on an interception return or an opponent fumble return originating on a scrimmage run or pass. A fumble during an interception return stays in this category.

**Special Teams Touchdown**:
A return Touchdown originating on a kickoff, punt or field goal, including a score after a fumble during the return.

**Blocked Kick**:
A field goal, punt or extra point stopped by the opposing Team. The Team that blocks the kick earns the credit.

**Own Fumble Recovery**:
A Team regains a ball fumbled by one of its Players, including when the same Player recovers it.

**Opponent Fumble Recovery**:
A Team recovers a ball fumbled by the opposing Team. A change of possession without a recovery earns no recovery credit.

**Points Allowed**:
The opposing Team's final score, including overtime and points scored by any unit. Clash uses this total for DEF/ST scoring.

**Total Yards Allowed**:
The opposing Team's net passing yards plus rushing yards. Return and penalty yards are excluded.

**Team Game Stats**:
A Team's statistical summary for one completed Game: the sum of its Players' contributions plus Team-only metrics. Penalties are Team-only: every accepted Foul committed by the Team counts, whether or not its Flag names a Player.
_Avoid_: Unassigned Team Credit, unassigned, Unassigned

**Team Record**:
A Team's Games won, lost, and tied through a Week. A Game is won by the Team with more points and tied when both have the same. For win percentage a tie counts as half a win and half a loss.

**Division Rank**:
A Team's place, 1 to 4, among its Division's Teams after a Week. Teams are ordered by win percentage, then point differential per Game, then points scored per Game, then win percentage in Games between the Teams still tied, and finally a fixed draw, so no two Teams share a place. The Team ranked 1 is the Division leader.

**Conference Rank**:
A Team's place, 1 to 16, among its Conference's Teams after a Week, in seeding order: the four Division leaders take places 1 to 4 and the other Teams places 5 to 16, each group ordered as for Division Rank.

**Rank Metric**:
A Team's standing among all Teams in a League for one tracked Team Game Stats metric, as of the end of a Week. It covers the Team's Games through that Week, as a cumulative total and a per-Game average, each ranked separately. A Team on bye keeps its previous values and is still ranked. Every Rank Metric has an Allowed twin, built from the same metric of the Team's opponents.
