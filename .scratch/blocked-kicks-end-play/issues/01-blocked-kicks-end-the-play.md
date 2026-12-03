# 01: Blocked punts and Field Goals end the play

**What to build:** A blocked punt or Field Goal ends the action immediately and gives the ball to the other Team, with no recovery, return, out-of-bounds, or safety branches after the block.

- Punt: `snap → punt → puntBlocked → possessionChange`. The receiving Team takes possession at the punter's spot, 15 yards behind the line of scrimmage, or at the kicking Team's 1-yard line when that spot would be in or behind its end zone. `punt` Event Yards records that movement (−15, or the shorter distance to the 1).
- Field Goal: `snap → fieldGoalKick → fieldGoalBlocked → possessionChange`. The defending Team takes possession at the holder's spot, 7 yards behind the line, or at the kicking Team's 1-yard line when closer. NFL Rule 11-4-2 exception (2) excludes kicks ending behind the line from the spot-of-kick rule, so the holder's spot stands in for the general scrimmage-kick recovery spot (Rule 9-3).
- Extra Point is unchanged: a block already ends the Play.

Blocks remain counted (`punts_blocked`, `fg_blocked`, blocked Extra Points) with the blocker named. Without the blocked-punt safety, an unassigned safety is unreachable, so `unassigned_safeties` is removed and Team safeties become the sum of Player safeties. Missed Field Goal returns are unchanged.

Rationale: no blocked kick occurs in the 272 translated games; blocks are real but uncommon, and their recovery and return branches carry the most intricate kick logic and the only unassigned-safety path.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Punt and Field Goal sections of the Play Types design document describe only the ending branches above, with the depth rule and NFL rationale; recovery, return, out-of-bounds, and safety branches after a block, and the `puntRecovered`, `puntLost`, `fieldGoalRecovered`, `fieldGoalLost`, and `fieldGoalOutbounds` Events, are gone.
- [x] The validator accepts the two new branches, requires the depth-based kick Event Yards when field position is known (and a value from −depth through 0 otherwise), and rejects anything after `possessionChange` on a blocked kick.
- [x] Blocked kicks still credit `punts_blocked` and `fg_blocked`; TypeScript and SQL statistics no longer carry blocked-recovery logic, and both agree.
- [x] `unassigned_safeties` is removed from the representation, generated artifacts, schema, and docs; Team safeties equal summed Player safeties.
- [x] Tests cover both branches, the 1-yard-line limit, and rejection of the removed sequences; `npm run check` and `npm run db:validate` pass, and the 272 loaded games still validate.

## Comments

- 2026-12-03: Blocked punts and Field Goals now end with `possessionChange`; the kick Event records −15 (punt) or −7 (Field Goal), or the distance to the kicking Team's 1-yard line when shorter, checked exactly when field position is known and within −depth..0 otherwise. Removed the recovery, return, out-of-bounds, and safety branches after a block and the blocked-recovery logic in TypeScript and SQL statistics. Removed `unassigned_safeties` through the representation generator (schema, generated metrics, contracts, docs). Documented branches: Punt 17 → 10, Field Goal 9 → 3. Play Types 0.66, Conceptual Model 0.28, Logical Data Model 0.41, Metric Reference 0.13.
- Verification: `npm run check` passed (223 tests). The schema change required `npm run db:rebuild` (previous database saved to `database/nonstop.backup.duckdb`); the 272 games were reloaded with `node tmp/new-school/all-weeks/scripts/load-db.ts` and passed the full audit, and `npm run db:validate` passed. Plays, Events, Player stats, and Team stats (apart from the removed column, which was 0 everywhere) match the `database/*.json` exports exactly.
