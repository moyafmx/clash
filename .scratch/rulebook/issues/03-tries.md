# 03: Extra Point and Two Point Conversion

**What to build:** Adjudicate every modeled Try and return the resulting score and next legal setup.

**Blocked by:** [02: Rush and Pass outcomes without a change of possession](02-rush-and-pass.md), [Shared Event interpretation 01: Share Kickoff and scrimmage Event interpretation](../../rulebook-event-interpretation/issues/01-share-kickoff-and-scrimmage-interpretation.md)

**Status:** resolved

- [x] Cover good, missed, and blocked Extra Points, and every supported Two Point Conversion success and failure branch.
- [x] Award the correct points to the scoring Team. A failed interception during a Try produces no normal scrimmage possession change.
- [x] Verify a Try at positive stopped time and at an expired Clock, with zero Duration and the correct following free-kick setup when play continues.
- [x] Every Try branch in the catalogue has an independently expected result exercised through the Rulebook.
- [x] Interpret Try branches through the shared module in both the Rulebook and record validation. Remove the duplicate Try sequence checks for migrated branches. Pass Try context explicitly where the same Event opening can describe ordinary scrimmage.


## Comments

The shared `interpretTry` interprets all Extra Point and Two Point Conversion branches. The caller supplies the Try type: the Rulebook's starting Play Type, or the stored Play Type during record validation. Record validation now calls the shared interpreter, and the old Try grammar in `checkActionType` is gone. Both seams reject a successful conversion short of the goal line, a stopped conversion past it, a fumble, and an Extra Point result credited to someone other than the kicker. The Rulebook awards the points and keeps the Try untimed. It places the Try in the touchdown Drive or makes it a Transition Play, and returns Kickoff and Onside Kick setups. In `test/rulebook-tries.test.ts`, 39 tests cover all 18 catalogue branches plus assist and push-out variants. Each produced record also passes record validation. All 272 saved Games still validate. A Try at an expired Clock returns its scored state. The Period transition after it is Ticket 09.
