# 01: Two Point Conversions reject fumbles

**What to build:** Narrow the Two Point Conversion model so a conversion is a rush or pass action that ends directly in `twoPointConversionGood` or `twoPointConversionFailed`, with no fumble branches. Any completed conversion Play containing a `fumble` (and therefore `fumbleRecovered` or `fumbleLost`) is rejected at the completed-batch boundary as an unsupported sequence. The interception branch and every other conversion branch remain unchanged.

Fumble recovery then serves only the original action and returns. The conversion-specific recovery rules go away: scoring a recovered fumble as a good conversion, the suppressed possession change, the touchdown prohibition after recovery, and the bookkeeping that prevents a second result Event.

Rationale: none of the 139 conversions in the 272 translated games fumbles, the branches are vanishingly rare in the NFL, and they account for 12 of the 31 documented conversion branches while adding a third mode to the most intricate recovery logic.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Two Point Conversion section of the Play Types design document lists no fumble Events or fumble branches; its documented branches expand to 19 (from 31), and the shared fumble and own-recovery expansion rules state that they do not apply to conversions.
- [x] Every documented conversion branch still validates and round-trips through DuckDB and JSON; the branch-count assertion reflects 19.
- [x] A conversion containing a fumble after the snap, dropback, run, completion, or sack is rejected, whether recovered by either Team and whether it ends good or failed.
- [x] Fumble recovery for Rush, Pass, and return Plays behaves exactly as before (existing recovery, two-fumble, and continuation tests pass unchanged).
- [x] Model-adjustment and other test cases that describe conversion fumbles are removed or converted into rejection cases; the exported Play Type examples contain no conversion fumbles.
- [x] Glossary, logical data model, and metric documentation contain no remaining claims that a conversion can fumble.
- [x] `npm run check`, `npm run db:rebuild`, and `npm run db:validate` pass.

## Comments

- 2026-12-03: Removed fumble branches from Two Point Conversion. The validator rejects any conversion containing a fumble; fumble recovery now has two modes (original action, return) and the conversion-score-after-recovery path is gone. Play Types (0.65), Conceptual Model (0.27), and Logical Data Model (0.40) updated; documented conversion branches expand to 19. Removed 5 conversion-fumble model-adjustment cases, narrowed the backward-recovery scoring test to Rush, and added a rejection test across all six openings and three recovery outcomes.
- Verification: `npm run check` passed (220 tests). `npm run db:rebuild` loads dimension seeds only, so the 272 translated games were reloaded with `node tmp/new-school/all-weeks/scripts/load-db.ts` (43,924 Plays, 171,747 Events, 44,196 Game States; audit passed under the new validator), then `npm run db:validate` passed.
