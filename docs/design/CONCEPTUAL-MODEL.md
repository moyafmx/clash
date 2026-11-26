# Clash conceptual model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.6         | Draft  | 2026/11/25   |

This initial model describes the record of a football game. It uses the language in the [Clash glossary](../../GLOSSARY.md). Play Type scripts and Rulebook behavior are outside this model.

## Entities and identity

Each Team, Game, Drive, Play, Event, and Game State has its own identity. Correcting its details does not make it a different entity. This model does not prescribe an ID format or storage scheme.

| Entity | Attributes and references |
|---|---|
| **Team** | `teamId`; `teamCode`; `teamName`; `region`. |
| **Game** | `gameId`; `homeTeamId` and `awayTeamId` for the two participating Teams. |
| **Drive** | `driveId`; `teamId` of the assigned Team; `driveOrder` in its Game. |
| **Play** | `playId`; type; `playOrder` in its Drive; Duration in game-clock time; Clock Status immediately after the Play (running or stopped). |
| **Event** | `eventId`; kind; details relevant to interpreting it; `eventOrder` in its Play. |
| **Game State** | `gameStateId`; teams, scores, possession, down, field position, period, Clock and its running or stopped status, timeouts, and whether the Game is complete. |

Each property defined by an entity has a distinct name across entities. References may reuse the name of the identity they reference, such as `teamId`.

A Team has two identifiers, `teamId` and `teamCode`; each is unique and never changes, including when its NFL Franchise relocates. Other entities refer to a Team by its `teamId`.

A Team's `teamName` excludes its geographic `region`. Every Team has a nonblank `teamName` and `region`, with surrounding whitespace removed. Team names are unique without regard to capitalization; multiple Teams may share a region. Neither field has a specified maximum length.

A Play's type identifies it as a Kickoff, Pass, or another kind of Play. The scripts for Play Types are maintained and versioned in code; Play Type is not an entity in this model.

## Relationships and cardinalities

- A Game has exactly two Teams; each Drive is assigned to one of those teams.
- A Game has zero or more ordered Drives; each Drive belongs to exactly one Game.
- A Drive has one or more ordered Plays; each Play belongs to exactly one Drive.
- A Play has one or more ordered Events; each Event belongs to exactly one Play.
- Each Play has exactly one Initial Game State, and each Initial Game State is associated with exactly one Play. It belongs to the same Game as the Play.
- Every Game State belongs to exactly one Game. An incomplete Game has no final Game State; a completed Game has exactly one final Game State. The final Game State has no associated Play.

## Drive boundaries

A kickoff Play starts a new Drive assigned to the receiving team. The receiving team has possession in that Play's Initial Game State. A kickoff always results in the receiving team taking control in this initial model. Its first Event is a receiving-team catch, an out-of-bounds kick, or a touchback kick; the kick itself is not a separate Event.

For a non-kickoff Play that changes possession, the Play belongs to the Drive of the team that possessed the ball when the Play began; the next Drive starts with the next Play. A conversion attempt after a touchdown belongs to the touchdown Drive.

## Clock between Plays

Clock means the Game Clock, never the Play Clock or a real-life clock. Play Duration excludes time between Plays. The Rulebook determines the end-of-Play Clock and Clock Status from the Initial Game State, Duration, and Events. The next Play has its own Initial Game State; a separate end-of-Play Game State is not recorded. The game-clock time that runs between Plays can be derived from the calculated end clock and the next initial clock, accounting for period changes. This does not measure real-world elapsed time.

## Appendix: Revision History

| Version | Date       | Summary of Changes                                           |
| ------- | ---------- | ------------------------------------------------------------ |
| 0.6     | 2026/11/25 | Rename Simulated Team to Team and SimGame to Game; Team gets `teamId` and `teamCode`, and references use `teamId`. |
| 0.5     | 2026/11/25 | Use a repo-relative link to the glossary. |
| 0.4     | 2026/11/25 | Clarify Team name uniqueness by lowercase comparison. |
| 0.3     | 2026/11/25 | Give entity properties distinct names. |
| 0.2     | 2026/11/25 | Add Simulated Team name and geographic region. |
| 0.1     | 2026/11/24 | Definition of initial entities: SimGame, Drive, Play, Event, Game State. |
|         |            |                                                              |
|         |            |                                                              |

