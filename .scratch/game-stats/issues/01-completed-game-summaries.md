# 01: Completed-Game summaries

**What to build:** Obtain Player Game Stats for the full participating Team Rosters and exactly two Team Game Stats summaries for a completed Game, with identity, provisional participation, and final and per-Period scores. Establish the completed-Game calculation and real-storage testing contract used by later slices.

**Blocked by:** None (can start immediately).

**Status:** resolved

## Acceptance criteria

- [x] Use current Team membership, assumed unchanged throughout a Season. Include unavailable and nonparticipating Players with zero statistic lines; historical rosters remain out of scope.
- [x] Enforce Game/Player and Game/Team identity and correct Week, Team, and opponent identification. Produce summaries only for completed Games, recognized by their final Game State.
- [x] Calculate Team final points and points by Period, including unplayed Periods and overtime, from Game States.
- [x] Keep snaps null and derive provisional games_played from any nonzero counted Player statistic, excluding itself and snaps. Retain the future Players on Field TODO and ensure later metric additions participate in the proxy.
- [x] Expose one completed-Game result contract for validated records and current rosters. Reuse existing whole-Game validation and completed-Game fixture builders.
- [x] Provide working TypeScript and SQL calculations for this slice, JSON/database round trips, and independently expected result assertions. Add metric columns with their working slice rather than placeholder calculations for future tickets.
- [x] Document the Metric Reference structure and the shared additive assigned-plus-unassigned and signed-longest rules, with formula entries for the metrics introduced here.
- [x] Update the separate Metric Reference with this slice's Player and Team formulas, shared-rule links, and documented intentional exceptions; keep domain-document responsibilities and version histories consistent.
- [x] Deliver matching TypeScript properties/parsers, SQL schema and executable queries, JSON representations, and storage round trips for this slice, including explicit unassigned Team fields where applicable.
- [x] Test the completed-Game result contract with validated shared fixtures, independently expected values, and real DuckDB TypeScript/SQL parity; keep the full required project checks passing.
- [x] Follow local ticket completion and Git policies when implementing: resolve this ticket with verification evidence in the same approved commit as its completed work.

## Execution note

The user authorized ticket 01 only. Work is sequential, with no parallel workstreams. Do not begin ticket 02 or any later ticket without explicit permission.

## Comments

- 2026-12-02: Implemented roster-wide PlayerGameStats, two TeamGameStats rows, identity and participation placeholders, final/Period scoring, independent TypeScript and executable SQL calculations, parsers, SQL tables, and JSON representations. Added the separate Metric Reference and updated domain models. Stored auditing rejects incomplete, missing, stale, or inconsistent materialized summary sets.
- Verification: TDD at the approved completed-Game result seam; targeted summary and model-example tests passed. `npm run check` passed all 137 tests plus source, lint, type, and documentation checks. `npm run db:rebuild` loaded 32 Teams, 1,664 Players, and 272 Games from seed JSON; `npm run db:validate` passed. Generated summaries were verified in in-memory DuckDB and JSON round trips, not inserted in the persistent seed database.
- Review: performed Standards and Spec reviews sequentially against the current checkout and ticket 01, respecting the user's prohibition on parallel workstreams. No remaining findings. Later metric families were deliberately excluded from this slice.
- Commit checkpoint: implementation and verification complete; awaiting the user-required commit-message approval. Set Status to resolved and check the final acceptance item immediately before the approved commit. Leave the parent spec and tickets 02–09 open.

- 2026-12-02: User instructed proceeding to ticket 02 after the proposed ticket 01 checkpoint. Resolving ticket 01 in that checkpoint; the parent feature remains open.
