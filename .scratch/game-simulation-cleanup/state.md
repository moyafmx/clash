# Game simulation cleanup checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Behavior-preserving cleanup of the game simulation code (P1 to P10, 8aa0a64 to 57a400b) so agents read it more easily. The operator approved commits 1 to 3 of the plan: (1) delete dead exports, dead fallbacks and one-caller wrappers; (2) one helper per repeated rule; (3) reshapes that remove branches (Play Sheet Choice table, penalty choice without fallback recursion, Team Ratings once per Team, split foul enforcement and foul table, private recorder state, composites knot table, tighter types, bound League IDs in SQL). Commit 4 (glossary renames and docs) is not approved. Excluded: suspected bugs (kicking-Team foul on a scoring return, safety ranking in penalty choice, fumble advance under 8-7-4, empty League after a failed sim:season, 32-bit seed truncation), moving foul drawing into the Action Generator, narrowing record checks to one Game, the legacy translator's Game File writer, stats SQL, rebuild-db schedule loading (verifying it would need db:rebuild, which drops simulated Leagues).

## Working state
Branch `main`, baseline `3f3139c`. One commit per approved plan commit.

## Progress
Commits 1 `4164b49` (dead weight), 2 `c500d8d` (one helper per rule) and 3 (reshapes) are committed. Commit 2 dropped a half-distance yards helper, because an options object added more than it removed. Commit 3 skipped one sub-point: the literal 120 in play-type.ts is a step of a desperation ladder, not the Two-Minute Warning. The approved scope is complete.

## Verification
At commit 3: `npm run check:fast` passed (328, 124 DuckDB tests skipped). The DuckDB test files for the touched areas pass (107). The pin script (`/tmp/claude-1001/s/403165006708/scratchpad/verify.sh`, seeds 1 and 7 against `3f3139c`) is byte-identical, and the calibration report output is identical. The full `npm run check` has not been run; the pre-push hook runs it.

## Pending approvals
Commit 4. Whether the excluded bugs become tickets.

## Next action
None in scope. The operator decides on commit 4 and on tickets for the excluded bugs.
