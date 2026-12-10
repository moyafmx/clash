# The legacy translation is retired, and League DEFAULT keeps its own Game Files

The legacy translation turned the 272 legacy Games into Clash records. Those Games supported the first tests and benchmarked the first simulation. That work is done, so the translator, its tests, and the code that read its output are removed. The tag `legacy-translation-final` marks the last commit that has them. [ADR-0006](0006-standalone-clock-plays.md) and the resolved `.scratch/done/legacy-translation-*` specs keep their references to the translator as history.

League `DEFAULT` keeps the 272 Games. They were exported once as Game Files to `data/leagues/DEFAULT/`, next to the seed files but ignored by Git, and `db:rebuild` loads them from there. The export was a one-off script, not part of the codebase. If a later model change breaks these files, they are fixed or exported again by hand.

The legacy data no longer shapes the model or the simulation:

- `sim:calibrate` compares two simulated Seasons. There is no legacy benchmark.
- Offsetting penalties always have their flags. The model accepted flagless offsetting only because 28 legacy Plays recorded an offset without its fouls. Those Plays now carry one flag per Team, with Foul Names chosen by hand, because the legacy data does not name the fouls.
- The Clock between Plays mode that matched the legacy Games' snap volume stays the default, renamed `stopWhenOutbounds`.
- The Foul Name mapping in the [Logical Data Model](../design/LOGICAL-DATA-MODEL.md) now lists the NFL fouls each Foul Name represents.

## Considered Options

- **Keep the translator in the repository, marked deprecated**: rejected. Unused code still gets read, searched, and maintained. The tag restores it if it is ever needed.
- **Keep the translated Games as the calibration benchmark**: rejected. The simulation is past the stage where matching the legacy Games was the goal.
- **Keep the flagless-offsetting allowance for the legacy Games**: rejected. It admits records that cannot occur under the NFL Rulebook. Fixing 28 Plays is cheaper than keeping the exception.
- **Track the DEFAULT Game Files in Git**: rejected. They take about 125 MB, too large for GitHub, and are reference data the code does not need.
