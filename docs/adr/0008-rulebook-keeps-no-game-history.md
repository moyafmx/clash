# The Rulebook keeps no Game history, and the simulation owns time between Plays

The Rulebook interprets one completed action at a time. Each call receives everything it needs: the Initial Game State, the last used Play ID, the Drive context, and the overtime history. The Rulebook checks those inputs and returns that action's Play records, resulting Game State, and allowed Play Types. The Game Recorder keeps the Game's Plays, Events, and Game States and assembles each call's inputs from them. The two are separate entities with different jobs, and the Rulebook's checks are not duplicates of the Game Recorder's work: they are how the Rulebook rejects bad input from any caller, tests included.

Time between Plays belongs to the simulation, as the [Rulebook design](../design/RULEBOOK.md) states. The simulation chooses the runoff and identifies when it reaches a Clock pause, such as the Two-Minute Warning or the end of a Period, then asks the Rulebook to record the matching Clock Play under [ADR-0006](0006-standalone-clock-plays.md). A runoff that reaches no pause updates the next Initial Game State without a Rulebook call. The Rulebook only interprets Events and the Play Sheet only selects Plays, so neither owns this step. The arrangement is not perfectly pure, but it works, and changing it is not worth the cost.

## Considered Options

- **Fold the Game Recorder into the Rulebook so the Rulebook keeps the Game's history**: rejected. Keeping records is not interpreting Events, and the merge would erase the split between the two entities.
- **Pass the Rulebook a plain "N seconds ran between Plays" input and let it decide on the warning or Period end**: rejected. It would move a simulation decision into the Rulebook for little gain.
