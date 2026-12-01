# Glossary - Clash Football Engine

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.19        | Draft  | 2026/12/01   |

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

**Team Roster**:
All Players belonging to a Team; its size is not fixed.
_Avoid_: Simulated Team Roster

**NFL Player**:
A person who plays football for an NFL Team.

**Player**:
A player in the simulation, named and modeled after an NFL Player. Every Player belongs to exactly one Team at a time.

**Player Unit**:
A group of Players assigned to offense, defense, or kicking/punting. Each Player belongs to exactly one Player Unit according to their Detailed Position.

**Player Position**:
A simplified designation of a Player's position. Each Player has exactly one Player Position; a long snapper has the Position OL.

**Detailed Position**:
A Player's specific football position. Each Player has exactly one Detailed Position, which determines their Player Position and Player Unit; a long snapper belongs to the kicking/punting unit.

**Player Role**:
An ongoing assignment a Player can have in addition to their Player Position, such as kick returner (KR) or punt returner (PR). A Player can have both return roles, which do not change their Player Unit.

**Player Attributes**:
The properties of a Player, including identity, age, Position, injury status, and Base Ratings.

**Base Ratings**:
The Player Attributes describing a Player's characteristics and abilities, such as height, speed, and tackling.

**Formation**:
The number of on-field Players assigned to positions or position groups for a unit, including in kick Plays. An offense Formation includes exactly one QB and the other skill positions; the five offensive linemen are implicit. Kick Formations are specified separately from offense Formations.

**Players on Field**:
The specific Players participating in a Play as determined by their teams' Formations.

### Game and play

**Clock**:
The Game Clock in a Game, never the Play Clock or a real-life clock. An expired Clock has no time remaining, although a required Conversion may still follow.

**NFL Game**:
A scheduled contest between two NFL Teams, with an identity that continues before, during, and after play.

**NFL Game Result**:
The final score and outcome of an NFL Game.

**NFL Team Score**:
The points an NFL Team has accumulated in an NFL Game.

**Game**:
A contest between two Teams. It does not require a corresponding NFL Game.
_Avoid_: SimGame, Simulated Game

**NFL Season**:
One year of NFL competition, named by the calendar year in which it starts.

**Season**:
A season in the simulation. A Season modeled after an NFL Season is named by that season's starting year; a Season not modeled after one, such as a test Season, is named by a label.
_Avoid_: Simulated Season

**Week**:
A numbered round of a Season's regular season. Each Team plays at most one Game in a Week; a Week without a Game is that Team's bye.

**Game State**:
The situation in a Game at a point in time, including the teams, score, possession, down, field position, period, clock, timeouts, and whether the Game is complete. It contains the information needed to determine valid Play Types.

Plays start before the Clock runs out, except an Extra Point or Two Point Conversion immediately following a touchdown that consumed the Period's remaining time. Such a conversion remains in the touchdown's Period.

**Rulebook**:
The entity that interprets and can judge or qualify a completed Play's Events, in order and in the context of the pre-Play Game State and information such as Play Duration. It determines the resulting field position, Down, and score, uses the `possessionChange` Event to identify a change of possession, determines the Clock value at the end of the Play and whether it is running or stopped, and determines whether the Period has ended. It deterministically produces the next Game State and the set of valid Play Types for the next Play, without adding Events to the Play; the Game State contains the end-of-Play Clock value, and when the Clock is running, the Rulebook does not determine its value at the start of the next Play. It also determines valid Play Types for the initial Game State; a completed Game has no valid next Play Types.

Future versions may handle more complex scenarios, while the Rulebook's main responsibility remains interpreting Plays to determine the resulting Game State and valid next Play Types.

**Play Sheet**:
The entity both Teams use to select the setup for the next Play, using the same selection logic for each Team. For each Play, it selects a valid Play Type as the intended starting action from the perspective of the Team with possession, then chooses each Team's Formation for that action and its Players on Field; the recorded Play Type describes the action that occurs. Selection uses weighted randomness influenced by the Down, Yards To Down, Yards To Goal, both Teams' scores, Period, Clock and its status, and both Teams' remaining timeouts. Formation selection depends only on the selected action; Player selection depends only on the Formation and Players' attributes and roles. Both selections can use weighted randomness, and injury status can make a Player unavailable.

**Yards To Down**:
The distance the offense must gain for a first down.

**Yards To Goal**:
The distance from the ball's current position to the defense's goal line.

**Game Result**:
The final score and outcome of a completed Game.
_Avoid_: Simulated Game Result

**Team Score**:
The points a Team has accumulated in a Game.
_Avoid_: Simulated Team Score

**Drive**:
A numbered grouping of Plays within a Game assigned to one Team, rather than an entity with its own identity. Kickoff and Onside Kick Plays belong to no Drive; the following scrimmage Play starts a new Drive for the Team with possession.

**Transition Play**:
A Play that belongs to no Drive: a Kickoff, an Onside Kick, or a conversion after a transition-play touchdown or defending-Team return touchdown.

**Play Type**:
A classification of a Play by its original action and scoring context, rather than the action intended. Later turnovers and returns do not change that classification; Two Point Conversion retains its conversion classification regardless of the action used.

The initial Play Types are Kickoff, Rush, Pass, Punt, Extra Point, Field Goal, Two Point Conversion, and Onside Kick.

**Conversion**:
An Extra Point or Two Point Conversion attempted by the scoring Team after a touchdown, consuming no game-clock time.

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
The signed net result of a Play, measured for Rush and Pass in the starting Possession Team's direction; a good Field Goal records kick distance. Yard Gain is not the sum of the Play's Event Yards.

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

**Tackle Outbounds**:
An action ending ball-carrier movement when an opponent forces the carrier out of bounds.

**Player Outbounds**:
An action ending ball-carrier movement when the carrier goes out of bounds without being forced out by an opponent.

**Fair Catch**:
A reception of a kick that ends the Play without a return.

**Touchdown**:
A scoring outcome in which a Player reaches or possesses the ball in the opposing Team's end zone, ending the Play.

**Safety**:
A scoring outcome that awards points to the opposing Team when the ball carrier is tackled in their own end zone.

**Event Name**:
The name of the action, outcome, or milestone recorded by an Event.

**Snap**:
The Event that starts a Play. Every Play except a Kickoff or Onside Kick starts with a Snap as its first Event.

