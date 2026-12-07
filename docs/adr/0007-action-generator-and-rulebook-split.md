# The Action Generator produces Events and the Rulebook alone interprets them

A simulated Play passes through three separate entities. The Play Sheet selects a Play Call from the Rulebook's allowed Play Types. The Action Generator produces the action's ordered Events and elapsed Clock time. The Rulebook interprets those Events into Play records, the resulting Game State, and the next allowed Play Types. The Action Generator never decides field position, score, Down, possession, or Clock status, and the Rulebook never invents a football Event. The probabilistic logic is ported from an earlier engine, GameSim, where one class picked plays, produced events, applied the rules, and recorded stats together, and branched mid-action on rule results. Clash already has a Rulebook verified against the NFL Rulebook and 272 recorded Games, so keeping one owner of the rules lets the Rulebook adjudicate every simulated action. Stored Games are validated by an independent walk over their records that confirms the Rulebook's output and shares only its Clock rule definitions. The Action Generator keeps only the ball position it needs to choose an ending, such as a touchdown or a touchback, and a disagreement with the Rulebook fails the Game instead of being corrected.

Clash code never imports, loads, or runs GameSim files. Its formulas and constants are rewritten in Clash.

## Considered Options

- **Run GameSim and translate its output**: rejected. GameSim applies its own rules, and its play choice cannot see the Rulebook's allowed Play Types.
- **The Action Generator asks the Rulebook mid-action**: rejected. The Rulebook interprets completed actions, and a mid-action contract would blur the boundary this decision draws.
