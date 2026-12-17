# Record Player First Downs and Fourth Down Conversions as Sideline Stats

Status: resolved

Source: grilling session of 2026-12-16. Decision record: `docs/adr/0011-sideline-stats-cross-checked.md`. Terms: First Down, Player First Down, Fourth Down Conversion, Sideline Stats, and Snap Count in `GLOSSARY.md`.

## Problem Statement

Game Stats credits Team first downs (Rushing, Passing, Penalty, Total) and Team Fourth Down Conversions, but no Player gets credit for either. These outcomes can't be credited from Events the way yards or tackles are, because whether an action earned a first down depends on the Rulebook's final outcome for the Play, after fouls, and the Events don't record that outcome. Today the Team totals are reconstructed after the Game from Game States and Events, written once in TypeScript and once in SQL, and nothing confirms that the reconstruction agrees with what the Rulebook decided.

## Solution

While the Game is played, the Game Recorder credits each Player First Down and Fourth Down Conversion, split into Rushing, Passing, and Receiving. It already counts Snap Counts the same way. These counts, together with the Snap Count, become a Player's **Sideline Stats**, stored as one row per Player per Game. Game Stats reports six new Player metrics from them. Team metrics don't change and are still reconstructed. Each Team's Player totals must equal its reconstructed totals exactly. Both the Game record check and `npm run db:validate` enforce this, so either count being wrong shows up as a failure.

## User Stories

1. As a League analyst, I want each Player's Rushing First Downs per Game, so that I can see which rushers move the chains.
2. As a League analyst, I want each passer's Passing First Downs per Game, so that I can judge quarterbacks by drives extended.
3. As a League analyst, I want each receiver's Receiving First Downs per Game, so that I can judge receivers by drives extended.
4. As a League analyst, I want each Player's Rushing, Passing, and Receiving Fourth Down Conversions per Game, so that I can see who converts on fourth Down.
5. As a League analyst, I want a QB scramble's first down credited as a Rushing First Down to the quarterback, so that credit follows the NFL convention for rushing attempts.
6. As a League analyst, I want a completed pass that earns a first down credited to both the passer (Passing) and the receiver (Receiving), so that both sides of the completion get credit.
7. As a League analyst, I want a first down reached by a later ball carrier after a lateral or a recovered fumble credited to the Player with the rushing attempt or reception, never to the later carrier, so that credit is one rule with no exceptions.
8. As a League analyst, I want a touchdown on a scrimmage action to count as a Rushing or Passing First Down, so that the stat follows the NFL.
9. As a League analyst, I want a First Down earned only by a defensive foul credited to no Player, so that Penalty First Downs stay Team-only.
10. As a League analyst, I want a gain past the line to gain that an accepted offensive foul cancels to earn no Player First Down, so that credit follows the Rulebook's final outcome, not the raw movement.
11. As a League analyst, I want Conversions never to earn a First Down, so that extra points and two-point conversions don't inflate the counts.
12. As a League analyst, I want Players without a First Down to show 0, so that every Player's Game Stats row is complete.
13. As a League analyst, I want the Team's Rushing first downs to equal the sum of its Players' Rushing First Downs, so that the Player and Team views never disagree.
14. As a League analyst, I want the Team's Passing first downs to equal the sum of its Players' Passing First Downs, and also their Receiving First Downs, so that each completion is counted once on each side.
15. As a League analyst, I want the Team's Fourth Down Conversions to equal its Players' Rushing plus Passing Fourth Down Conversions, so that the Team total and the Player split agree.
16. As a League analyst, I want Team metrics unchanged (Rushing, Passing, Penalty, and Total first downs; one Fourth Down Conversions total), so that existing reports and Rank Metrics keep working.
17. As the maintainer, I want a simulated Game whose Sideline Stats disagree with the Team reconstruction to fail the Game record check, so that adjudication or attribution bugs surface during simulation.
18. As the maintainer, I want `npm run db:validate` to fail when stored Sideline Stats disagree with the SQL Team reconstruction, so that bugs in stored Leagues surface too.
19. As the maintainer, I want the TypeScript and SQL Game Stats calculations to agree on the six new Player metrics, so that the existing agreement check covers them.
20. As the maintainer, I want Game Files to carry Sideline Stats in place of Snap Counts, so that a Game can be stored and checked again from its file.
21. As the maintainer, I want test fixtures' Game records to carry Sideline Stats, so that every Game's records stay complete.
22. As the maintainer, I want the Snap Count rules and checks to stay as they are inside Sideline Stats, so that this change doesn't alter snaps or Games played.
23. As the maintainer, I want the season simulation to stay close to its 45 s baseline, so that the extra counting doesn't slow it down.
24. As the maintainer, I want League DEFAULT rebuilt with Sideline Stats, so that the stored League has the new metrics.
25. As an agent working in the repo, I want the names (Sideline Stats, the table, the Game File entry, the catalog group) to be consistent, so that I can find every part of the feature by one term.

## Implementation Decisions

- **Sideline Stats record** replaces the Snap Count record: one row per Player per Game with the Game identity, Player, Team, snaps, and six counts: rush first downs, pass first downs, receiving first downs, rush fourth-down conversions, pass fourth-down conversions, and receiving fourth-down conversions. A row exists only for a Player with at least one snap. Any Player credited with a First Down was on the field, so he always has a row.
- **Names**: table `fact_player_sideline_stats` (replaces `fact_player_snaps`), Game File entry `sidelineStats` (replaces `snaps`), record type `PlayerSidelineStats`, parser `parsePlayerSidelineStats`, the entity module renamed from snap to sideline-stats, record check `checkSidelineStats` (replaces `checkSnapCounts`), Game Recorder output `sidelineStats`. `SNAP_START_EVENTS` keeps its name.
- **Game Recorder** credits a Player First Down when the Rulebook's final outcome for the Play gives the offense a new series of Downs, or a touchdown, and the action earned it (see First Down in the glossary). It doesn't use the Rulebook's movement-only `newSeries` flag directly, because that flag is set before fouls are applied. The credit goes to the rusher (Rushing), or to the passer (Passing) and the receiver (Receiving). It is a Fourth Down Conversion when the Play started on fourth Down. If the Recorder needs the Rulebook to report the final outcome, the Rulebook's result may expose it. The Rulebook still keeps no Game history (ADR-0008).
- **Stat catalog**: six new Player-only metrics, `rushFirstDowns`, `passFirstDowns`, `receivingFirstDowns`, `rushFourthDownConversions`, `passFourthDownConversions`, and `receivingFourthDownConversions`. Being Player-only, they create no duplicate Team columns. They join `gamesPlayed` and `snaps` in a catalog group named `sideline` (renamed from `participation`), stored beside the Player's other metrics. `fact_player_game_stats` gains the six columns.
- **Game Stats**: the TypeScript and SQL calculations read the six metrics from Sideline Stats with a left join, default 0, the same way snaps are read. The Team reconstruction of first downs and Fourth Down Conversions stays as it is, in both languages. No new Team metric; no Rank Metric change.
- **Cross-check**: `checkSidelineStats` keeps every Snap Count rule and adds, per Game and Team:
  - the Player Rushing First Downs add up to the Team's rushing first downs;
  - the Player Passing First Downs add up to the Team's passing first downs;
  - the Player Receiving First Downs equal the Player Passing First Downs;
  - the Player Rushing plus Passing Fourth Down Conversions equal the Team's Fourth Down Conversions;
  - the Player Receiving Fourth Down Conversions equal the Player Passing ones.
  
  There is no tolerance. `npm run db:validate` runs the same comparison against the SQL Team reconstruction. A mismatch is fixed by following the NFL Rulebook, in whichever count is wrong.
- **Data**: the schema, row mappings, Game File reading and writing, league loading, and backups move to the new table and entry. League DEFAULT is re-simulated (seed 1) and rebuilt. Glossary entries are already written. The module map in AGENTS.md and `sql/README.md` are updated where they name snaps.

## Testing Decisions

- Tests check outward behaviour only: what a simulated Game records and what Game Stats reports. They don't check how the Game Recorder counts internally.
- **Seam 1: a simulated Game plus the Game record check** (prior art: the Snap Count tests in the game-simulation tests):
  - every seeded Game's Sideline Stats pass the cross-check;
  - the check rejects altered Sideline Stats: a moved First Down, a Receiving count off by one, a Fourth Down Conversion where the Play wasn't on fourth Down;
  - attribution edge cases are found in seeded Games and checked against the rules: a scramble, a lateral or recovered-fumble advance past the line to gain, a scrimmage touchdown, a first down earned by an accepted defensive foul, and a gain cancelled by an offensive foul.
- **Seam 2: Game Stats in TypeScript and SQL** (prior art: the snaps assertions in the game-stats and game-stats-integration tests): the six metrics equal the fixture's Sideline Stats, a Player without a row gets 0, the SQL result equals the TypeScript one, and the Player stat validation rejects impossible values.
- Game Files round-trip with `sidelineStats`. The existing Game File and roundtrip tests cover this once their fixtures carry the new record.
- Verify with `npm run check:fast`. Run the season benchmark and `npm run db:validate` after rebuilding DEFAULT.

## Out of Scope

- Team-level splits of Fourth Down Conversions into rushing and passing.
- Third Down Conversions per Player.
- Rank Metrics for any new metric.
- Splitting Snap Counts by offense and defense.
- Deleting or rewriting the Team reconstruction.
- Calibration targets for the new metrics.

## Further Notes

- Sideline Stats can't be rebuilt from a Game File's Plays and Events. A Game File without them can't produce Player First Downs (ADR-0011).
- Any change to the First Down rule must change both the Rulebook and the Team reconstruction, or the cross-check fails.

## Comments

- 2026-12-16: Implemented. The Game Recorder credits Player First Downs and Fourth Down Conversions into `fact_player_sideline_stats` (renamed from `fact_player_snaps`); Game Stats reports the six Player metrics in TypeScript and SQL. Deviation: the TypeScript Player-vs-Team cross-check runs in the Game Stats calculation (which every simulated and stored Game goes through), not in the Game record check, because the record check can't reach the Team reconstruction; the record check keeps receiving = passing. `db:validate` compares each Team's Player sums with the SQL Team reconstruction. Verified: `npm run check:fast`, `npm run check`, `npm run sim:sweep -- --seeds 64` (17,408 Games, 0 failures), DEFAULT re-simulated with seed 1 and `npm run db:validate` passing.
- 2026-12-16: Follow-up from review. The Rulebook's result now reports `firstDown` (the action earned it and the new series stands after fouls); the Game Recorder only attributes it to Players. Added the edge-case tests at the Rulebook seam (scramble, own-Team recovery advance, scrimmage touchdown, defensive-foul first down, offensive foul cancelling or pulling back the gain, dead-ball foul after the gain, Period-ending gain) and a seeded-Game attribution test (scramble credited to the quarterback, recoverers not credited).
