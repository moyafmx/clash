# Generate rushing actions (P4)

Status: resolved
Blocked by: 04

Spec: [game simulation plan](../spec.md), section "Generate rushing actions (P4)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

2026-12-06. Done, with the Season-total calibration gate moved to P7.

- `src/action-generator.ts` with `src/action-generator/{ball,rush,tackle,fumble}.ts` ports GameSim's run, kneel, tackle, fumble, and safety. The ports keep GameSim's runner choice, its yards draw and big-play and tackle-for-loss adjustments, its fumble odds and even recovery odds, its tackler biased by distance with an assist one time in four, and its play durations rounded to whole seconds. A run keeps the Clock running 85% of the time and otherwise ends with `playerOutbounds`. An own recovery goes out of bounds 5% of the time.
- Clash differences, each because the Clash Event grammar excludes the GameSim outcome:
  - Every tackle names a tackler. GameSim leaves 10% uncredited, and Clash uses that roll only for unforced out-of-bounds exits.
  - The fumble comes before the ending Event, not after the tackle.
  - A recoverer never fumbles again (about 1 recovery in 100 in GameSim).
  - Movement after a recovery stops one yard short of the recovering Team's own goal line. Clash excludes a safety or touchback after a recovery.
  - A kneel loses 1 or 2 yards and uses 1 to 2 seconds of play time. The between-Play runoff takes the rest of GameSim's roughly 42 seconds.
- The placeholder's run is now `generateRush`.
- Play Types 0.77: the Fumble branch table lists lost fumbles after QB keepers and scrambles. The Rush text and the Rulebook already allowed them, and the property test found the table was missing them.
- `ActionLog` turns `-0` yards into 0, which JSON and DuckDB store anyway. The Game File round-trip test caught it.
- `sim:calibrate` adds Season rush yards per attempt.

Evidence:
- `test/action-generator.test.ts` passes. It generates 5,000 seeded runs, keepers, scrambles, and kneels in random situations. Each one matches a documented Rush or Fumble branch once optional assists and named recovery endings are reduced to their base form, and `adjudicatePlay` accepts each one. The test requires that every main branch appears, including own-recovered and lost fumbles.
- `npm run check:fast` passed: 430 tests, 307 passed, 123 DuckDB tests skipped, 0 failed. `node --test test/rulebook-turnovers.test.ts test/play-types.test.ts`, including DuckDB, passed 50 of 50 after the Play Types change.
- `npm run sim:sweep -- --seeds 10` prints `2720 Games, 0 failures`, median 10.2 ms per Game across parallel workers.
- Calibration (`calibration/p4.md`). Season totals fail as expected, because every scrimmage Play is a run, for example 22,527 rush attempts against 14,635. The rates match. Yards per carry are 4.83 against 4.74. RB yards per carry are 4.85 against 4.93. RB lost fumbles per 1000 rushes are 4.9 against 6.3. The total gates are now a P7 Verify box.
- Single-threaded speed on this machine: 4.8 ms per Game at P3 and 6.1 ms at P4 (1.27x).
