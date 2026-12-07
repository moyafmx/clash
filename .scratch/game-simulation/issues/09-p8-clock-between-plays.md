# Manage the Clock between Plays (P8)

Status: resolved
Blocked by: 08

Spec: [game simulation plan](../spec.md), section "Manage the Clock between Plays (P8)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

## Answer

Timeouts and hurry-up are ported. `src/play-sheet/timeout.ts` picks a timeout caller after each Play for either Team, the defense included (operator note): a random 1% offense or 0.3% defense, then late in Q2, Q4 and overtime to stop a running Clock. It never follows a Play that reached the Two-Minute Warning. `src/game-simulation/runoff.ts` adds the 5 to 13 second hurry-up (0 to 4 to save a field goal). Like GameSim, it stops the Clock between Plays after out-of-bounds endings and kneels; the setting `clockBetweenPlays: 'nfl'` keeps the Rulebook's NFL Clock status instead.

Evidence. Six timeout tests and one for the setting; `npm run check:fast` passed (449 tests, 326 passed, 123 DuckDB skipped). The 10-Seed sweep ran 2720 Games with 0 failures. Scrimmage Plays +3% and timeouts used +7% against legacy; points, pass and rush attempts, punts, field goals by band, two-point attempts, overtime Games, and kneels all pass. Speed 1.3x of P7 with about 30% more Plays per Game. See `calibration/p8.md`.

Moved to P9: onside kicks (+19% to +38% across five Seeds), and the Player gates that fail on Depth Chart differences (ticket 12).
