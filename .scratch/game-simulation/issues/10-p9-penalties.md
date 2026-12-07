# Generate penalties (P9)

Status: resolved
Blocked by: 09

Spec: [game simulation plan](../spec.md), section "Generate penalties (P9)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

## Answer

Built and verified. The two open calibration boxes moved to P10 (operator decision, 2026-12-06).

Fouls come from GameSim's table with Clash Foul Names (`src/action-generator/fouls.ts`); the offended Team keeps the better of accepting and declining, each adjudicated by the Rulebook, in GameSim's order (`src/play-sheet/penalty-choice.ts`).

Dropped or simplified, recorded here as the spec asks:
- Leverage (6 a Season) has no Clash Foul Name.
- One foul per Play (GameSim allows two), so no offsetting fouls.
- No fouls on extra points or two-point conversions. GameSim also skipped two-point conversions. Extra points are skipped because Game validation rejects a Penalty Play right after a Clock Play before a conversion ("A Timeout or warning cannot change the situation"), although the Rulebook accepts it. Open for the operator: whether that check should allow a Penalty Play that replays the conversion.
- A punt-return foul is a spot foul; `kickEndOrFoulSpot` covers fouls during the kick, which GameSim's table does not generate.

Evidence. check:fast 451 tests, 328 passed, 123 DuckDB skipped, 0 failed. Sweep 2720 Games, 0 failures. Accepted penalties −4%, penalty yards −8% against legacy. Speed 1.33x of P8.

Open. Onside kicks +30% (on the gate; +19% to +38% across Seeds). Player gates fail on Depth Chart differences (ticket 12).
