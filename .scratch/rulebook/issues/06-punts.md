# 06: Punt outcomes

**What to build:** Adjudicate supported Punts and return the receiving Team’s award or the result of a return.

**Blocked by:** [04: Interceptions, fumbles, and turnover on downs](04-turnovers-and-recoveries.md)

**Status:** resolved

- [x] Cover fair catch, downing, out of bounds, touchback, and block. Verify the approved blocked-Punt spot including the cap at the kicking Team’s 1.
- [x] Cover every punt return ending and supported own-Team recovery and lost fumble continuation.
- [x] Verify Play records, Clock, possession, field position, and next choices for each branch through the public Rulebook.
- [x] Make the shared module the only grammar for supported Punt sequences. Consume its blocked-kick, return, and continuation facts in adjudication and record validation.


## Comments

Punt Events now go only through the shared `interpretAction` (`punt` entry). The Rulebook adjudicates:
- fair catch, downed, and out of bounds at the punt's end;
- touchback at the 20;
- block at the punter's spot, capped at the kicking Team's 1;
- returns, touchdowns, own recoveries, and lost-fumble continuations.

Each Punt is in the Drive and stops the Clock. `test/rulebook-kicks.test.ts` covers all nine catalogue branches, their assist and push-out variants, the capped block, and the continuation. Matching rejections at both seams cover a short touchback distance and a snap to someone other than the punter. The full suite passed 354 tests, and all 272 saved Games still validate.
