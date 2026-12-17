# Player First Downs are recorded during the Game and checked against the Team's reconstructed first downs

Whether an action earned a first down depends on the Rulebook's final outcome for the Play, after fouls, and the Events do not record that outcome. The Rulebook reports whether each Play's action earned a first down, and the Game Recorder credits it to the rusher, or the passer and receiver, while the Game is played. It stores the credits as Sideline Stats, beside the Snap Count, in one row per Player per Game. Sideline Stats are the record of Player First Downs and Fourth Down Conversions, because they come straight from the Rulebook's outcome.

Game Stats also reconstructs first downs and Fourth Down Conversions afterwards from Game States and Events, but only as a check, never as the record. The TypeScript reconstruction credits each Player and must match every Player's Sideline Stats exactly, so a credit given to the wrong Player on the right Team fails. The SQL reconstruction stays at Team level: `npm run db:validate` requires each Team's Player totals to match it exactly. A mismatch means one of the two counts is wrong, and it is fixed by following the NFL Rulebook.

## Considered Options

- **Derive Team first downs from Sideline Stats and delete the reconstruction**: rejected. Two independent counts that must agree catch adjudication and attribution bugs that a single count would hide.
- **Check the TypeScript reconstruction at Team level only**: rejected. Team totals hide a credit given to the wrong Player on the right Team, which is where new attribution bugs are most likely.
- **Report Player First Downs from the reconstruction and store nothing**: rejected. The reconstruction re-derives the Rulebook's outcome from what the Events and Game States show; the stored credits come from the outcome itself, so only they can serve as the check's other side.
- **Split Team Fourth Down Conversions into rushing and passing**: rejected. The Team keeps only its total, and the split stays at the Player level.

## Consequences

- Player First Downs and Fourth Down Conversions are reported from Sideline Stats only. The reconstruction never fills in missing credits: a Game File whose Sideline Stats lack a first down its Plays earned fails the TypeScript check.
- The TypeScript check is per Player and the SQL check is per Team, so a wrong-Player credit in a stored League is caught only when its Game is recalculated in TypeScript.
- Test fixtures may take their Sideline Stats from the TypeScript reconstruction, since the check requires the two to be equal.
- Any change to the first-down rule must change both the Rulebook and the reconstruction.
