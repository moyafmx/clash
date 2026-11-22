# Clash Engine Project Description

Clash is an American football simulation engine that generates game events through weighted random rolls.

## Football Concepts

### General

**NFL**: National Football League. For terminology purposes NFL will be used as meaning "real-life". For example NFL Team means "a real-life team".

### Team

**NFL Franchise**:
An enduring NFL organization whose identity continues as its players and coaches change. There are exactly 32 NFL franchises.
_Avoid_: NFL Team when referring specifically to the organization.

**NFL Team**:
The football participants of an NFL Franchise considered collectively.
_Avoid_: NFL Franchise when referring specifically to the football participants.

**NFL Team Roster**:
All players belonging to an NFL Team. An NFL roster usually (but not necessarily) has 52 NFL players.
_Avoid_: Team, franchise.

### Player

**NFL Player**:
A person who plays football for an NFL Team. Within this project's scope, every NFL Player belongs to a team at all times, and a change of team does not change the player's identity.

**Player Unit**:

Group of players assigned to a specific phase of the game: offense, defense, or kicking/punting.

**Player Position**:
A position is a player's designated role within a unit, defining their primary responsibilities and functions during a game.

Offense Player Positions: 

* Skill positions [QB, RB, WR, TE]
* Offensive linemen (OL): [LT, LG, C, RG, RT]

Defense Player Positions: [DE, DT, NT, LB, CB, FS, SS]

Kick/Punt Positions: [PK, P, LS, KR, PR]

**Player Attributes:**

[id, name, age, pos, injuryStatus, baseRatings[]]

| Category      | Key    | Meaning           | Typical influence                           | Most relevant Positions |
| ------------- | ------ | ----------------- | ------------------------------------------- | ----------------------- |
| Physical      | `hgt`  | Height            | Jump balls, reach                           | WR, TE, CB, S           |
| Physical      | `stre` | Strength          | Push, run blocking, shedding blocks         | OL, DL                  |
| Physical      | `spd`  | Speed             | Separation, pursuit, breakaway gains        | RB, WR, CB, S           |
| Physical      | `endu` | Endurance         | Stamina (no effect yet; D8)                 | All                     |
| Passing       | `thv`  | Throwing vision   | Reading the defense, avoiding Interceptions | QB                      |
| Passing       | `thp`  | Throwing power    | Pass distance, deep passes                  | QB                      |
| Passing       | `tha`  | Throwing accuracy | Completion probability                      | QB                      |
| Ball-carrying | `bsc`  | Ball security     | Resisting Fumbles                           | RB, WR, TE, QB          |
| Ball-carrying | `elu`  | Elusiveness       | Breaking tackles, yards after contact       | RB, WR                  |
| Receiving     | `rtr`  | Route running     | Separation from coverage                    | WR, TE, RB              |
| Receiving     | `hnd`  | Hands             | Catching reliability                        | WR, TE, RB              |
| Blocking      | `rbk`  | Run blocking      | Run Play success                            | OL, TE                  |
| Blocking      | `pbk`  | Pass blocking     | Pass protection                             | OL, TE, RB              |
| Defensive     | `pcv`  | Pass coverage     | Pass defense                                | CB, S, LB               |
| Defensive     | `tck`  | Tackling          | Bringing down the ball carrier              | LB, S, DL               |
| Defensive     | `prs`  | Pass rushing      | Pressure and sacks                          | DL, LB                  |
| Defensive     | `rns`  | Run stopping      | Shedding blocks, stopping runs              | DL, LB                  |
| Kicking       | `kpw`  | Kicking power     | Kickoff and Field Goal distance             | K                       |
| Kicking       | `kac`  | Kicking accuracy  | Field Goal and extra-point accuracy         | K                       |
| Kicking       | `ppw`  | Punting power     | Punt distance and hang time                 | P                       |
| Kicking       | `pac`  | Punting accuracy  | Punt placement                              | P                       |

### Game (Match)

**NFL Game**:
A scheduled football contest between two NFL Teams. Its identity continues before play begins, during play, and after completion.

**NFL Game Result**:
The final score and outcome of an NFL Game.

**NFL Team Score**:
A team's accumulated points in an NFL Game.

**Game State:**

Home / Away Team (immutable throughout the game)

Offense / Defense Team (changes based on ball possession)

Down [1, 2, 3, 4]

Yards To Down

Yards To Goal

Period: [Q1, Q2, Q3, Q4, OT]

Clock: seconds left in the period.

Clock status: [running, stopped]

Points for Home / Away Team.

Timeouts for Home / Away Team.

### Play

**Play:** 

A Play is a set of ordered game events. The play has a defined starting and ending point. It is formally called a Down.

**Play Type**: 

Play classification based on its Defining Event.

[Kickoff, Pass, Run, Punt, Field Goal, Extra Point, Two Point Conversion, Kneel]

**Snap**: 

the action for starting a play. However, Kickoffs do not have a snap.

**Formation for Offense / Defense Teams:** 

number of on-field players in a unit assigned to each position.

Offense formations are specified using only skill positions, since there are always five linemen on the field;

Defense formations are specified by the number of Linemen, Linebackers, and Defensive backs:

Examples of Offense formation: [3 WR, 1 RB, 1 TE]; [2 WR, 2 RB, 2 TE]

Examples of Defense formation: [4-2-5], [3-4-4], [4,3,4]

**Players on Field for Offense / Defense Team:** 

Specific players from each team participating in a play, as determined by the team's formation.

### Event

**Event:**

An Event is a specific action, outcome, or milestone that occurs within a Play. Events are the most granular elements of a football game. Every Play contains at least one Event.

Non-exhaustive list of events: 

| Group                        | Events                                                       |
| ---------------------------- | ------------------------------------------------------------ |
| Kickoffs                     | `kickoff`, `onsideKick`, `touchbackKick`, `kickReturn`, `onsideKickRecovery`, `kickReturnTD` |
| Punts                        | `punt`, `touchbackPunt`, `puntReturn`, `puntReturnTD`        |
| Runs                         | `rush`, `rushTD`, `kneel`                                    |
| Passes                       | `dropback`, `sack`, `pass`, `passCompletion`, `passIncomplete`, `passTD`, `interception`, `interceptionTD`, `touchbackInterception` |
| Kicks for points             | `ExtraPointGood`,`ExtraPointMissed `, ``FieldGoalGood`,`FieldGoalMissed `, ` |
| Fumbles                      | `Fumble`, `FumbleRecovery`, `FumbleTD`, `touchbackFumble`    |
| Two-point tries and safeties | `TwoPtConversion`, `TwoPtConversionMade`, `defSafety`        |
| Bookkeeping                  | `possessionChange` (kickoff, punt, missed field goal or turnover), `tackle`, `StartOfDrive` |

## 