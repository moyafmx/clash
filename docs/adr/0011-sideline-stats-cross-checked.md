# Player First Downs are recorded during the Game and checked against the Team's reconstructed first downs

Which Player earned a first down depends on the Rulebook's final outcome for the Play, after fouls, and the Events do not record that outcome. Game Stats therefore cannot credit Player First Downs or Fourth Down Conversions the way it credits Event stats. The Rulebook reports whether each Play's action earned a first down, and the Game Recorder credits it to the rusher, or the passer and receiver, while the Game is played. It stores them as Sideline Stats, beside the Snap Count, in one row per Player per Game. Team first downs and Fourth Down Conversions are still reconstructed afterwards from Game States and Events, in both TypeScript and SQL. Each Team's Player totals must match its reconstructed totals exactly, both in the record checks and in `npm run db:validate`. A mismatch means one of the two counts is wrong, and it is fixed by following the NFL Rulebook.

## Considered Options

- **Derive Team first downs from Sideline Stats and delete the reconstruction**: rejected. Two independent counts that must agree catch adjudication and attribution bugs that a single count would hide.
- **Split Team Fourth Down Conversions into rushing and passing**: rejected. The Team keeps only its total, and the split stays at the Player level.

## Consequences

- Sideline Stats cannot be rebuilt from a Game File's Plays and Events. A Game File without them cannot produce Player First Downs.
- Any change to the first-down rule must change both the Rulebook and the reconstruction.
