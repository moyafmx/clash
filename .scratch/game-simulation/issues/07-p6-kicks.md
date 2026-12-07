# Generate kicking actions (P6)

Status: resolved
Blocked by: 06

Spec: [game simulation plan](../spec.md), section "Generate kicking actions (P6)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done. Two calibration items are deferred to P7 and P8.

- `src/action-generator/{kickoff,punt,field-goal,conversion}.ts` port GameSim's kickoff (with its 35-yard touchback setting, short kicks for weak legs, and kicks after a safety), onside kick, punt (aiming short of the end zone by accuracy), field goal and extra point (GameSim's make table, the leg-strength distance shift, and the accuracy boost), and Two Point Conversion (even pass and run split through the P4 and P5 scripts, with no fumbles).
- `kickFirstTouch` is on every Kickoff. It is marked `landingZone` when the kick lands between the goal line and the 20.
- The placeholder is now a placeholder Play Sheet whose every action comes from a ported script. It kicks off, goes for two 10% of the time, and on 4th down kicks a field goal from 38 yards out or closer and punts otherwise. It goes for it on 4th and 1 in opponent territory, and passes 56% of the time. It never kicks onside or calls timeouts. P7 replaces it.
- `actionContext` takes the offense explicitly, which is the kicking Team on free kicks.
- Clash differences:
  - A good field goal takes at most 5 seconds (GameSim 4 to 6), as the Rulebook requires.
  - Kick returns stop at the 1-yard line, because Clash excludes kickoff safeties.
  - A kick return never ends out of bounds, because GameSim does not distinguish it.
- Calibration. The operator decided on 2026-12-06 not to baseline individual kickers, because no floor gets seeds to agree. The K rows were removed, and Season field goals by distance band are gated with the Team totals.

Evidence:
- `test/action-generator.test.ts` covers every starting Play Type with 5,000 seeded actions. Each matches a documented branch for its recorded Play Type and `adjudicatePlay` accepts it. The test diagnostic lists 23 documented branches never generated. Most are GameSim gaps: fair catches, blocked kicks, punts out of bounds or downed, sack fumbles, return fumbles, and fumble touchbacks. The rest are rare: run and completion safeties, and keeper and scramble lost fumbles.
- `npm run check:fast` passed: 430 tests, 307 passed, 123 DuckDB tests skipped, 0 failed.
- `npm run sim:sweep -- --seeds 10` prints `2720 Games, 0 failures` and 116 overtime Games across 10 seeds (legacy: 13 in one Season).
- `calibration/p6.md`. The rates match: field goals made 78.0% against 75.4%, extra points 90.3% against 91.4%, touchbacks 19.0% against 18.9%, yards per punt 47.6 against 47.4, completion 60.5% against 61.0%, yards per attempt 6.77 against 6.85, interceptions 2.43% against 2.58%. Season totals run about 25% low (91 scrimmage Plays per Game against 123), and the 30 to 39 yard band misses at −39%. Both items move to P7 and P8 boxes.
- Single-threaded speed: no change from P5 (12.9 against 12.4 ms per Game, measured back to back on a loaded machine).
