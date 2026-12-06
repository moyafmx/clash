# 04: Interceptions, fumbles, and turnover on downs

**What to build:** Resolve scrimmage recoveries and possession changes, including actions that span multiple Play records.

**Blocked by:** [02: Rush and Pass outcomes without a change of possession](02-rush-and-pass.md), [Shared Event interpretation 01: Share Kickoff and scrimmage Event interpretation](../../rulebook-event-interpretation/issues/01-share-kickoff-and-scrimmage-interpretation.md)

**Status:** resolved

- [x] Cover own-Team recoveries, effective interceptions and lost fumbles, turnover on downs, supported touchbacks, and the documented return endings.
- [x] Assign resulting possession, field position, Down, score, and Play Yard Gain in the correct Team direction. Apply movement once across possession changes.
- [x] Preserve Event history and assign consecutive Play IDs and row-local Event boundaries for lost return fumble continuations. Assign all elapsed time to the last live-action record under the agreed Duration rule.
- [x] Exercise every in-scope scrimmage and turnover branch, including a whole-action example with two Play records and one resulting Game State.
- [x] Extend the shared module for effective turnovers, signed recovery movement, and continuation boundaries. Check the same classifications and Event groups on new actions and persisted adjacent Plays. Derive turnover on downs in the Rulebook from the interpreted action and Initial Game State.


## Comments

`interpretScrimmage` is now a single segment grammar for Rush, Pass, Interception, original Fumble, and continuation Fumble. It handles own recoveries with signed movement, the two-fumble limit, lost fumbles, both touchbacks, and return endings. A lost fumble by a returner closes the group. On a whole action the Rulebook gets consecutive groups. A stored row gets one group, ending after return movement when a continuation or enforcement row follows (`openEnd`). The old Rush, Pass, and Fumble branches in `checkActionType` are gone. Kick returns still use the old grammar until Tickets 05–07.

The Rulebook assigns Play IDs and row-local Event order. It records zero seconds and a running Clock on earlier rows, and the action's elapsed time and ending Clock on the last row. Field position follows effective movement in the starting Team's direction, and the result faces the Team holding the ball at the end. It applies 7-3-1(c) and 7-3-2, turnover on downs, touchback awards, and a stopped Clock after a change of possession.

`test/rulebook-turnovers.test.ts` has 16 tests covering every catalogue branch:
- own recoveries, including a second own recovery and a touchdown;
- interceptions, including assist and push-out variants, return touchdowns, and both touchbacks;
- lost fumbles from all six openings, return touchdowns, both fumble touchbacks, and a lost second fumble after own recovery;
- splits into two and three rows;
- turnover on downs, exact line to gain, and goal-to-go;
- matching rejections at both seams.

Each produced record also passes record validation. The two-row split round-tripped through record validation and in-memory DuckDB after the opening Kickoff. The full suite and all 272 saved Games pass.
