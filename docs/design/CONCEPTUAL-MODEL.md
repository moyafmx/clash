# Clash conceptual model

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.1         | Draft  | 2026/11/24   |

This initial model describes the record of a football game. It uses the language in the [Clash glossary](/home/fmoya/arco/castelo/build/swe/clash/GLOSSARY.md). Teams are referenced here but not expanded as entities. Play Type scripts and Rulebook behavior are outside this model.

## Entities and identity

Each SimGame, Drive, Play, Event, and Game State has its own identity. Correcting its details does not make it a different entity. This model does not prescribe an ID format or storage scheme.

| Entity | Attributes and references |
|---|---|
| **SimGame** | Identity; two participating Simulated Teams. |
| **Drive** | Identity; assigned Simulated Team; position in its SimGame. |
| **Play** | Identity; type; position in its Drive; Duration in game-clock time; Clock Status immediately after the Play (running or stopped). |
| **Event** | Identity; kind; details relevant to interpreting it; position in its Play. |
| **Game State** | Identity; teams, scores, possession, down, field position, period, Clock and its running or stopped status, timeouts, and whether the SimGame is complete. |

A Play's type identifies it as a Kickoff, Pass, or another kind of Play. The scripts for Play Types are maintained and versioned in code; Play Type is not an entity in this model.

## Relationships and cardinalities

- A SimGame has exactly two Simulated Teams; each Drive is assigned to one of those teams.
- A SimGame has zero or more ordered Drives; each Drive belongs to exactly one SimGame.
- A Drive has one or more ordered Plays; each Play belongs to exactly one Drive.
- A Play has one or more ordered Events; each Event belongs to exactly one Play.
- Each Play has exactly one Initial Game State, and each Initial Game State is associated with exactly one Play. It belongs to the same SimGame as the Play.
- Every Game State belongs to exactly one SimGame. An incomplete SimGame has no final Game State; a completed SimGame has exactly one final Game State. The final Game State has no associated Play.

## Drive boundaries

A kickoff Play starts a new Drive assigned to the receiving team. The receiving team has possession in that Play's Initial Game State. A kickoff always results in the receiving team taking control in this initial model. Its first Event is a receiving-team catch, an out-of-bounds kick, or a touchback kick; the kick itself is not a separate Event.

For a non-kickoff Play that changes possession, the Play belongs to the Drive of the team that possessed the ball when the Play began; the next Drive starts with the next Play. A conversion attempt after a touchdown belongs to the touchdown Drive.

## Clock between Plays

Clock means the Game Clock, never the Play Clock or a real-life clock. Play Duration excludes time between Plays. The Rulebook determines the end-of-Play Clock and Clock Status from the Initial Game State, Duration, and Events. The next Play has its own Initial Game State; a separate end-of-Play Game State is not recorded. The game-clock time that runs between Plays can be derived from the calculated end clock and the next initial clock, accounting for period changes. This does not measure real-world elapsed time.

## Appendix: Revision History

| Version | Date       | Summary of Changes                                           |
| ------- | ---------- | ------------------------------------------------------------ |
| 0.1     | 2026/11/24 | Definition of initial entities: SimGame, Drive, Play, Event, Game State. |
|         |            |                                                              |
|         |            |                                                              |

