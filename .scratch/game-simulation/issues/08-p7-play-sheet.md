# Port the Play Sheet decisions (P7)

Status: resolved
Blocked by: 07

Spec: [game simulation plan](../spec.md), section "Port the Play Sheet decisions (P7)". The spec owns the Files, Build, You see, and Verify boxes. Copy each box's evidence here as it is checked.

No Clash code may import, load, or run a GameSim file. "Port" means a rewrite in Clash.

## Comments

## Answer

The Play Sheet ports GameSim's getPlayType, probPass, probOnside, the two-point chart, and the 4th-down table as an ordered rule table in `src/play-sheet/`. The placeholder is deleted. D1: decisions read both Teams' pre-game Team Ratings, starting QB, and kicker. D2: the tied-game rule that skips going for it applies only in overtime; a test pins a tied Q3 4th and 1 going for it.

Evidence. `test/play-sheet.test.ts` pins 12 rules with constructed Game States. `npm run check:fast` passed (442 tests, 319 passed, 123 DuckDB skipped). The 10-Seed sweep ran 2720 Games with 0 failures, and the game loop throws if a choice falls outside `allowedPlayTypes`. Decision rates match legacy (see `calibration/p7.md`). Speed is flat against P6 (8.1 to 8.4 ms against 8.0 to 8.2 ms per Game).

Moved to P8: Season-volume calibration, since Plays per Game are 93 against 123 without timeouts, hurry-up, and penalties; kneels and onside kicks, which depend on opponents spending timeouts.
