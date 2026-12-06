# 05: Kickoff and Onside Kick returns

**What to build:** Adjudicate supported Kickoff fair catches and returns and all Onside Kick outcomes.

**Blocked by:** [04: Interceptions, fumbles, and turnover on downs](04-turnovers-and-recoveries.md)

**Status:** resolved

- [x] Resolve Kickoff fair catch and all return endings, including optional assists, own-Team recoveries, and lost fumble continuations.
- [x] Resolve Onside Kick success, failure and the supported return endings, using each kick type’s starting possession convention.
- [x] Return the correct possession, spot, score, Clock, and legal setup. Verify Transition Plays stay outside Drives.
- [x] Exercise all in-scope branches through the public Rulebook with independent expectations. Preserve the existing touchback regressions.
- [x] Make the shared module the only grammar for Kickoff fair catches and returns and Onside Kick sequences. Reuse its return and continuation facts in both public seams.


## Comments

Kickoff and Onside Kick Events now go only through the shared `interpretAction` (`kickoff` and `onsideKick` entries). These entries replace the separate Kickoff-touchback interpreter and the legacy `checkActionType` branches. Returns reuse the scrimmage return, own-recovery, and split readers. The Rulebook adjudicates:
- fair catches at the catch spot, with no Clock time;
- returns, touchdowns, own recoveries, and lost-fumble continuations;
- every touchback award, including safety-kick origins;
- Onside Kick success, failure, and touchdown.

Kicks are Transition Plays with null Drive fields. All existing touchback regressions still pass. `test/rulebook-kicks.test.ts` covers each branch with its assist and push-out variants, and each produced record passes record validation. New Kickoffs without `kickFirstTouch` are rejected, while the same stored record still validates. The full suite passed 354 tests, and all 272 saved Games still validate.
