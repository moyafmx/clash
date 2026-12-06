# Shared Event interpretation checkpoint

Updated 2026-12-05

## Scope and approved decisions

The [spec](spec.md) and [foundation ticket](issues/01-share-kickoff-and-scrimmage-interpretation.md) cover the Kickoff touchbacks and ordinary Rush and Pass already implemented in Rulebook Tickets 01 and 02. The Rulebook applies football awards and transitions. Record validation checks the interpreted findings against stored records and roster membership. Later branches remain with their own tickets.

## Working state

Main is still at e418697. Preserve the staged Rulebook Ticket 01 change and the unstaged Ticket 02 changes. The shared interpreter and its call sites are uncommitted.

## Progress

Both callers now use the shared interpreter for the migrated Event sequences. The old validator branches remain only for cases outside the foundation scope. Legacy missing first touch stays distinct from explicitly recorded null first-touch details. No storage or historical JSON changes.

## Verification

All 95 focused tests passed, covering valid branches and matching rejections at both public seams and the Kickoff-to-Rush DuckDB round-trip. The complete-Game validator also accepted all 272 saved Games and 43,924 Plays. Standards and spec reviews found no blockers. Accepted type and test improvements are in the working tree. The full project check passed all 284 tests.

## Pending approvals

Keep the work uncommitted while the user reviews how the tickets fit together.

## Next action

Review the uncommitted foundation together with Rulebook Tickets 01–10. The shared interpreter is now the only Event grammar. It covers Tries, every action entry (snap, continuation, kickoff, onside kick, punt, Field Goal), boundary Events, and accepted-flag association. Record validation (`checkPlayType`, `checkPenaltyGroups`) and the Rulebook both use it. The legacy `checkActionType` has been removed.
