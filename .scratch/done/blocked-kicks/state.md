# Blocked Kicks checkpoint

Updated: 2026-12-14

## Scope and decisions

[Spec](spec.md) reviewed, five tickets approved. Exactly 20 isolated Seasons for calibration. Regenerate existing Game Files only after calibration passes.

## Working state

main at 591a46c, baseline b390585. Includes the earlier inventory and defensive metric changes.

## Progress and verification

Tickets 01–03 implemented. Focused action and kicking tests passed. Ticket 04 passed after the approved replay of the same 20 seeds. See [calibration](calibration.md). Ticket 05 complete. Both the staged and installed DEFAULT database passed verification. Stored 272 Games, 20 blocked punts, 20 blocked field goals and 5 blocked extra points. The original Game Files and database are in local-only/pre-blocked-kicks.p6nOyI.

Review of changes from b390585 led to independent yardage expectations, a calibrated threshold test, a named distance table, a shared attribution map, and documentation of the prerequisite schema and tuned formula.

Final implementation verification on main with the calibration changes applied passed all 501 tests in npm run check, including DuckDB. Local report at tmp/test-results/2026-12-14_194529.xml. The standalone SQL examples now return integer credit values for JSON consumers.
