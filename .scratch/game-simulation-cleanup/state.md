# Game simulation cleanup checkpoint
Updated: 2026-12-06

## Scope and approved decisions
Behavior-preserving cleanup of the game simulation code (P1 to P10, 8aa0a64 to 57a400b) so agents read it more easily. The operator approved commits 1 to 3 of the plan: (1) delete dead exports, dead fallbacks and one-caller wrappers; (2) one helper per repeated rule; (3) reshapes that remove branches (Play Sheet Choice table, penalty choice without fallback recursion, Team Ratings once per Team, split foul enforcement and foul table, private recorder state, composites knot table, tighter types, bound League IDs in SQL). Commit 4 (glossary renames and docs) was approved later, with the operator's names: CompletedGame, FoulEntry (field `entry`), action-generator/action.ts, RecordedAction for event interpretation's context, On-Field Ratings (`onFieldRatings`), and glossary entries for Depth Position, Game File and Game Recorder. Excluded: suspected bugs (kicking-Team foul on a scoring return, safety ranking in penalty choice, fumble advance under 8-7-4, empty League after a failed sim:season, 32-bit seed truncation), moving foul drawing into the Action Generator, narrowing record checks to one Game, the legacy translator's Game File writer, stats SQL, rebuild-db schedule loading (verifying it would need db:rebuild, which drops simulated Leagues).

## Working state
Branch `main`, baseline `3f3139c`. One commit per approved plan commit.

## Progress
Committed: 1 `4164b49` (dead weight), 2 `c500d8d` (one helper per rule), 3 `9f48c43` (reshapes), `cb71966` (check:sources rejects hand-written other-Team flips), and 4 (glossary renames and doc fixes). Commit 2 dropped a half-distance yards helper, because an options object added more than it removed. Commit 3 kept the literal 120 in play-type.ts, which is a desperation-ladder step. Commit 4 also corrected the glossary's Formation entry: the five offensive linemen are counted, not implicit.

## Verification
At commit 4: `npm run check:fast` passed (328, 124 DuckDB tests skipped). The DuckDB and other test files for the renamed modules pass (102). The pin script (`/tmp/claude-1001/s/403165006708/scratchpad/verify.sh`, seeds 1 and 7 against `3f3139c`) is byte-identical, and the calibration report output is identical. The full `npm run check` has not been run; the pre-push hook runs it.

## Pending approvals
A check that fails when a checkpoint names already-committed work as pending; it needs a structured line in state.md, which is the operator's format decision. The excluded suspected bugs were checked on 2026-12-06: the kicking-Team scoring-return foul, the safety-ranking comment, the League replace and the seed range are fixed; the 8-7-4 fumble advance stays as is by operator decision (simplicity over mirroring every special case).

## Next action
None in scope until the operator decides on either item.
