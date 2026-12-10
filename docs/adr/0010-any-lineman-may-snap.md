# Any lineman may snap, so an injured Player plays only quarterback or kicks

Clash required a C to snap on Rush, Pass, and Two Point Conversion Plays. Three Teams have only one C, so when he was hurt during a Game, the injured center had to stay on the field to snap. That made the center an exception to "an injured Player leaves the Game", alongside the QB, K, and P. We dropped the C requirement: any same-Team OL may snap. The line takes the top healthy C, else the top healthy lineman, and never an injured one. In the NFL, a guard or tackle snaps when no center is left.

The QB, K, and P exceptions stay. Thirteen Teams carry only two QBs, and every Team has one K and at most one P, so a Game can run out of healthy Players for those roles; without the exception the simulation would have no one to put there.

## Considered Options

- **Keep the C requirement and the injured-center exception**: rejected. It keeps an injured Player on the field when healthy linemen could snap, and the Game-level injury check had to carry a special case for it.
- **Drop every injury exception, relying on roster depth**: rejected. Two-QB Teams and single-specialist Teams can still run out within a Game.
