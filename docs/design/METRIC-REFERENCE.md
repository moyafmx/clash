# Clash Metric Reference

| Doc Version | Status | Last Updated |
| ----------- | ------ | ------------ |
| 0.1 | Draft | 2026/12/02 |

This reference owns calculation formulas for Player Game Stats and Team Game Stats. Entity identity and relationships belong to the [conceptual model](CONCEPTUAL-MODEL.md); property names, storage, and constraints belong to the [logical model](LOGICAL-DATA-MODEL.md). Terms follow the [glossary](../../GLOSSARY.md).

## Implemented coverage

Ticket 01 implements roster coverage, identity, provisional participation, and Team scores. Offensive production, returns, kicking, defense, penalties, advancement, Drives, and possession time will be added with their approved tickets. Their planned formulas are in the [feature specification](../../.scratch/game-stats/spec.md). Unimplemented metrics are not stored as placeholder zero columns.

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

Ticket 01 has no implemented counted Player action metrics, so all its Player rows have `games_played = 0`, even for Players named in Events. This is an incremental implementation, not a claim that no one participated. Later metric slices must extend both calculations to include every implemented counted Player metric, including negative contributions. Numeric identity metadata never constitutes participation.

Future TODO: once Players on Field exists, replace the contribution proxy with participation in at least one Play and calculate snaps from actual snap participation. Cancelled action and Plays consuming no Clock time can still establish participation. Implementing this mechanism is out of scope here.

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

The TypeScript entry point is `calculateGameStats`. The [Player SQL query](../../database/calculate-player-game-stats.sql) and [Team SQL query](../../database/calculate-team-game-stats.sql) calculate rows from source tables, independently of stored summary rows. They do not call TypeScript. The [completed-Game tests](../../test/game-stats.test.ts) compare expected results, execute SQL against in-memory DuckDB, and verify JSON and stored-row round trips. The stored-database audit permits Games without materialized summaries; if any summary exists for a Game, it requires both complete result sets to match their source Game and roster records.

## Appendix: Revision History

| Version | Date | Summary of Changes |
| --- | --- | --- |
| 0.1 | 2026/12/02 | Define the shared statistical contract and ticket 01 roster, participation, and scoring formulas with TypeScript and SQL evidence. |
