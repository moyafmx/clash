# 03: Carry injuries across Weeks

**What to build:** A Season is simulated Week by Week in one run, carrying injuries. Before each Week, a Player is out when any of his rows has start < Week <= end; his Team's Depth Chart leaves him out. When a Team has no healthy Player to snap (C), play quarterback (QB), or kick (K or P), the injured Player closest to returning (earliest `injury_week_end`, then Player ID) fills that role, within a Game and across Weeks; this replaces ticket 13's in-Game return rule. A Player filling in can be hurt again. `sim:season`, `sim:sweep`, and `sim:calibrate` use the loop; `sim:game` stays stateless. Same seed, same Season. See [spec](../spec.md), "Availability", "Depth Chart and shortage fallback", "Season runs", and "Validation" check 5.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] An injured Player misses exactly the Weeks his row says, except as a snap, QB, or kick fallback.
- [ ] The fallback picks the injured Player closest to returning, in the same Game and across Weeks.
- [ ] `sim:game` simulates with every Player healthy and writes no injury rows.
- [ ] The same seed reproduces the same Season.
- [ ] `db:validate` check 5 passes on a simulated League.
- [ ] Glossary entries Injury and Depth Chart match the behavior.
- [ ] `npm run check:fast` passes.

## Comments
