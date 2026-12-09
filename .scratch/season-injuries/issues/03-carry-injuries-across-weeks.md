# 03: Carry injuries across Weeks

**What to build:** A Season is simulated Week by Week in one run, carrying injuries. Before each Week, a Player is out when any of his rows has start < Week <= end; his Team's Depth Chart leaves him out. When a Team has no healthy Player to snap (C), play quarterback (QB), or kick (K or P), the injured Player closest to returning (earliest `injury_week_end`, then Player ID) fills that role, within a Game and across Weeks; this replaces ticket 13's in-Game return rule. A Player filling in can be hurt again. `sim:season`, `sim:sweep`, and `sim:calibrate` use the loop; `sim:game` stays stateless. Same seed, same Season. See [spec](../spec.md), "Availability", "Depth Chart and shortage fallback", "Season runs", and "Validation" check 5.

**Blocked by:** 01, 02

**Status:** resolved

- [x] An injured Player misses exactly the Weeks his row says, except as a snap, QB, or kick fallback.
- [x] The fallback picks the injured Player closest to returning, in the same Game and across Weeks.
- [x] `sim:game` simulates with every Player healthy and writes no injury rows.
- [x] The same seed reproduces the same Season.
- [x] `db:validate` check 5 passes on a simulated League.
- [x] Glossary entries Injury and Depth Chart match the behavior.
- [x] `npm run check:fast` passes.

## Comments

**2026-12-09, implementation.** `simulateSeason` runs the schedule in Week order and passes each Game the League's injuries so far; `simulateGame` turns those into the Players out in its Week (`isOut`) and hands them to `preparePersonnel` as `out` (Player to last Week out). `FieldPersonnel` keeps injured Players, from earlier Weeks or this Game, with their last Week out. They fill only the C, QB, and K/P roles, and only when no healthy Player with that Detailed Position is left, the one returning first (then by Player ID). Every other position draws from healthy Players only. The Play Sheet's quarterback and kicker come from the same rule (`FieldPersonnel.lead`). `sim:sweep` now runs each seed through `simulateSeason`; a failure ends that seed's Season. `sim:game` passes no injuries, so every Player is healthy. Check 5 is in `sql/validation/validate-injuries.sql`: an out Player may appear in that Week's Events only with Detailed Position C, QB, K, or P (it does not check the role he filled).

Verified: `check:fast` (462 tests), the DuckDB tests in `season.test.ts`, `sim:sweep --seeds 10` (2720 Games, 0 failures), `sim:season --league SIM1 --seed 1` then `db:validate`.
