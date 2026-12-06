# 01: Share Kickoff and scrimmage Event interpretation

**What to build:** Run the Kickoff touchback and no-turnover Rush and Pass branches already implemented in the Rulebook through one Event interpretation used by both adjudication and stored-record validation. Follow the [shared interpretation spec](../spec.md).

**Blocked by:** [Rulebook 02: Rush and Pass outcomes without a change of possession](../../rulebook/issues/02-rush-and-pass.md)

**Status:** resolved

- [x] Both public seams use the shared interpretation for the migrated branches. Remove their former duplicate grammar for those branches in the same change.
- [x] The shared result describes action classification, participant roles, Event grouping, signed movement, possession and terminal outcome without requiring Play IDs or an already-adjudicated result.
- [x] New touchback input still requires first touch. Historical records still validate without it, and the missing Event remains distinguishable from recorded null details.
- [x] Preserve roster, record identity, Clock continuity, storage shapes, and the behavior of branches outside this slice.
- [x] Verify valid and malformed sequences through both public seams, with independently expected outcomes. Verify Kickoff into scrimmage through complete-Game validation and real in-memory DuckDB.
- [x] Run the project check pipeline.


## Comments

Implemented locally. The Rulebook and record validation use the shared interpreter for Kickoff touchbacks and ordinary Rush and Pass. All 284 project tests passed. The complete-Game validator accepted all 272 saved Games and 43,924 Plays. The work remains uncommitted for review.

Resolved 2026-12-05. `src/event-interpretation.ts` is the only action grammar for the Rulebook and record validation, now covering every catalogue branch. `npm run check` passed 392 tests, including complete-Game validation and DuckDB round trips.
