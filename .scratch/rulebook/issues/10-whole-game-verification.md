# 10: Verify complete branch coverage and whole-Game recording

**What to build:** Verify the assembled regulation Rulebook against the entire supported Clash catalogue and through the recording path.

**Blocked by:** [08: Penalty adjudication](08-penalty-adjudication.md), [09: Regulation transitions and boundary Events](09-regulation-boundaries.md)

**Status:** resolved

- [x] Reconcile per-ticket branch coverage against all eleven Play Types, including branches documented in prose, optional Events, model adjustment examples, and penalty combinations.
- [x] Resolve any coverage gaps with independently expected successful public service cases. Missing-input rejection does not substitute for an adjudicated branch.
- [x] Verify representative regulation Games through complete-Game validation and a real in-memory DuckDB round-trip, including possession changes, separate enforcement, and generated boundary Events.
- [x] Verify historical compatibility, action statistics neutrality for generated Events, and the project check pipeline. Keep overtime, Team timeout requests, and elapsed-time simulation between Plays out of scope.
- [x] For each supported branch verify that adjudication and validation use the shared interpretation, that no second branch grammar remains, and that valid and malformed cases exercise both public seams with independent expectations.


## Comments

`test/rulebook-game.test.ts` records a regulation Game through the public service and the simulation's own bookkeeping. That bookkeeping supplies Play IDs, Drive context, continuation and enforcement Initial Game States, and the between-Play warning call. The Game covers four Periods, an interception with separate enforcement, a touchdown that crosses 2:00 with its Try, a returned Kickoff, halftime, a punt, a Field Goal, the between-Play warning, and an untied end.

The Game passes `checkGameRecords` and `checkStatsRoundTrip`, which covers the DuckDB round-trip, matching TypeScript and SQL Game Stats, and `checkStoredDatabase`. A second test shows the boundary Events change no Game Stats. The catalogue reconciliation now also checks every documented Field Goal branch. Other Play Types were already checked against `documentedBranches` in their own tests. No second branch grammar remains. The legacy names are gone from `src` and `test`.

Building the Game exposed and fixed two bugs:
- Kick Drive membership came from whether the caller passed Drive context, so a Kickoff could join a Drive. It now comes from the kick type.
- The regulation-end Game State kept its Down; the final state needs a null Down.

It also exposed a model conflict. NFLRB 4-8-2 enforces a penalty after the last Play of Q1 or Q3 "before the start of the succeeding period", but no non-Try Play may start at 0:00. The Rulebook rejects that case and cites the rule. It is flagged for the user.

`npm run check` passed 382 tests, and all 272 saved Games still validate. Spot-foul coverage follows Ticket 08's open stored-model question.
