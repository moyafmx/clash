# 01: Pregame toss and Kickoff touchbacks

**What to build:** Start a Game through the Rulebook and adjudicate the supported Kickoff touchback branches during regulation.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Rulebook simulates one pregame toss, returns the opening Kickoff state, and restores the receiving Team from the recorded opening Kickoff on reload.
- [x] Opening and subsequent supported Kickoff touchbacks return the agreed 20- or 35-yard award, including the midfield exception, the stopped Clock, and the legal next Play Types.
- [x] The service preserves opening Play ID and Event assignments, and historical records without kickFirstTouch remain valid for storage.
- [x] Exercise every touchback branch in this slice with independently expected Rulebook results.


## Comments

Implemented the pregame toss and opening Kickoff setup, restoration from a recorded opening Kickoff, and regulation touchbacks from the 20, 35, and midfield. Both opening awards and restoration from a historical record passed a real in-memory DuckDB round-trip. All 12 focused Rulebook tests, typechecking, and documentation checks passed. Touchbacks that exhaust the Period Clock depend on the Period transition behavior in ticket 09.
