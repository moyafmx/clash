# Staff the field (P3)

Status: resolved
Blocked by: 03

Spec: [game simulation plan](../spec.md), section "Staff the field (P3)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done.

- `src/personnel/composites.ts` ports the composite weights and position ratings, including GameSim's rating rescale, the 0.75 for K and P, and the 0.5 for a QB at KR or PR. `src/personnel/depth-chart.ts` rates each Player and builds the Depth Chart. Every healthy Player appears at every Depth Position: those who play it first, then everyone else as fallbacks, each group by position rating. In GameSim's legacy league file, this order matches the stored Depth Charts' top spots for 366 of 416 Team and position pairs. GameSim itself loads Depth Charts from the file, because its generator is missing from the code. `src/personnel/formations.ts` holds the Formation table. `src/personnel/players-on-field.ts` fills Formations with the fatigue rolls, fallbacks, energy changes, and `receiverRestShare` (in `SimulationSettings`, default 0.25). `src/personnel/team-ratings.ts` holds the Team composites. `preparePersonnel` in `src/personnel.ts` applies the home-field factor of 1.01 (GameSim's default) and computes pre-game Team Ratings from both Teams' starters.
- Changes beyond the spec:
  - Every offensive line starts with the Team's top healthy C. Clash requires a C to snap on scrimmage Plays, and GameSim's rating-only fill left the center out in 490 of 2720 sweep Games.
  - Injured Players never take the field. GameSim's last fallback puts them on; Clash throws instead, and no Formation needs it with the seed rosters.
  - Glossary 0.30: the Play Sheet entry says Player selection also depends on how much each Player has played so far in the Game.
- The placeholder now draws its kicker, holder, snapper, quarterback, runner, and tackler from the Players on Field, and the loop updates energy after every Play.

Evidence:
- `test/personnel.test.ts` (5 tests) passes. It checks that every Formation fills for all 32 Teams with 11 distinct, healthy Players and a C on the line. Over 10,000 tiring fills, the top WR plays more than the fourth. A fully rested top WR plays 75% (within 2 points) of snaps at 0.25 and every snap at 0. The Depth Chart leaves Aaron Donald out, and Team Ratings favor the home Team.
- `npm run check:fast` passed: 429 tests, 306 passed, 123 DuckDB tests skipped, 0 failed.
- `npm run sim:sweep -- --seeds 10` prints `2720 Games, 0 failures`, with a median of 19.6 ms per Game across parallel workers. On a single thread, measured on the same machine back to back, P2 took 3.0 ms per Game and P3 takes 4.8 ms (1.6x).
