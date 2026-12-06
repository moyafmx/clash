# 09: Regulation transitions and boundary Events

**What to build:** Advance a regulation Game across Periods and emit the five agreed boundary Events.

**Blocked by:** [03: Extra Point and Two Point Conversion](03-tries.md)

**Status:** resolved

- [x] Carry the situation across Q1 and Q3 and return the Q3 Kickoff directly after halftime using the opposite opening receiving Team and both timeout resets. Preserve the ending Clock separately from the next Period’s state.
- [x] Handle required expired-Clock Tries and final Try omission under the spec. Emit End of Regulation and, for an untied result, End of Game. Keep the temporary tied regulation result incomplete with no next Play Types.
- [x] Emit End of Period, Halftime, End of Regulation, End of Game, and Two-Minute Warning in the agreed situations. Verify warning at the end of a Play and on the separate 2:00 call, with no Team timeout charged.
- [x] Verify Event ordering, attachment and fields, Play End marker, and unchanged Play Duration and ending Clock for a warning appended between Plays.
- [x] Exercise all boundary outcomes in this slice through the public service, including reload before halftime and a required Try at the regulation boundary.
- [x] Apply boundary decisions to the shared action outcome. The interpreter recognizes approved bookkeeping Event placement without counting those Events as football movement, possession changes, or scoring. The Rulebook owns emission and timing.


## Comments

`splitBoundaryEvents` in the shared Event interpretation recognizes the trailing suffix of the five boundary Events and validates its fields and order. Record validation removes the suffix before reading the action and checks that boundary possession matches effective possession.

`createRulebook` wraps each adjudication with `closeAction`, which handles:
- the Q1/Q3 carry, with `endingClock`;
- halftime, giving the Q3 Kickoff to the opening Kickoff's kicker with timeouts reset;
- configurable `periodSeconds`;
- a tied or untied Q4 (`regulationEnd`);
- a required Try kept in its Period;
- final-Try omission when the Try cannot change the result;
- the in-Play Two-Minute Warning.

`rulebook.twoMinuteWarning()` handles the between-Play warning. Action adjudicators now always return the continuing next-Play set. A safety returns its end state, with the Kickoff as the `kickoff` setup.

`test/rulebook-boundaries.test.ts` covers every boundary through the public service, including reload before halftime and the required and omitted Q4 Try. It checks generated Event IDs, orders, possession, null fields, and the Play End marker. Record validation is tested against boundary order and possession. The full suite passed 366 tests, and all 272 saved Games still validate. Statistics neutrality is checked against a whole Game in Ticket 10.
