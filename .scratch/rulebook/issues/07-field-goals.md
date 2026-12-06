# 07: Field Goal outcomes

**What to build:** Adjudicate all supported Field Goal attempts, including misses with returns.

**Blocked by:** [04: Interceptions, fumbles, and turnover on downs](04-turnovers-and-recoveries.md)

**Status:** resolved

- [x] Cover good, unreturned missed, and blocked Field Goals. Verify made-kick distance and score, the 20-yard minimum award on an applicable miss, and the approved setup and block limits near the kicking Team’s goal line.
- [x] Cover returned misses from the receiving Team’s own goal line, including tackle, out of bounds, touchdown, own-Team recovery, and lost fumble continuation.
- [x] Apply the documented Clock rule where the branch establishes it. Preserve existing historical distances and Event Yard semantics.
- [x] Exercise every in-scope branch through the public Rulebook with independent expectations.
- [x] Make the shared module the only grammar for supported Field Goal sequences and returns. Apply placement and scoring rules in the Rulebook using its outcome and movement facts.


## Comments

Field Goal Events now go only through the shared `interpretAction` (`fieldGoal` entry). The Rulebook adjudicates:
- good kicks: three points, the distance from the seven-yard kick spot plus 10, the five-second limit, and the scorer's free-kick setups;
- unreturned misses at the kick spot or the 20;
- blocks at the holder's spot, capped at the 1;
- returned misses from the receiving Team's goal line, through tackle, out of bounds, touchdown, own recovery, and lost-fumble continuation.

Historical distances and Event Yards meanings are unchanged. Record validation still accepts any positive stored distance. `test/rulebook-kicks.test.ts` covers every branch, both sides of the 20 for misses, and both block spots. Both seams reject a wrong block spot for the same reason. The full suite passed 354 tests, and all 272 saved Games still validate.
