# 02: Rush and Pass outcomes without a change of possession

**What to build:** Adjudicate ordinary scrimmage outcomes through the Rulebook and return the next Game State, Play record, and legal choices.

**Blocked by:** [01: Pregame toss and Kickoff touchbacks](01-pregame-and-kickoff-touchbacks.md)

**Status:** resolved

- [x] Cover handoff, keeper, scramble, kneel, completion, incompletion, and sack branches. Leave fumble and effective turnover branches for ticket 04.
- [x] Apply the correct spot, Down, line to gain, goal-to-go, Play Yard Gain, and Clock effects, including tackle assist where supported.
- [x] Award touchdowns and supported safeties to the correct Team and return the corresponding Try or safety Kickoff setup, with distinct Try starting spots where applicable.
- [x] Verify all in-scope sequences and endings, including at the line to gain, with independently expected results at the public service seam.

## Comments

Resolved 2026-12-05. The Rulebook adjudicates every no-turnover Rush and Pass branch through the shared Event interpretation, with spot, Down, line to gain, goal to go, Yard Gain, Clock (including the 4-3-2(a) out-of-bounds restart), touchdowns, and safeties. `test/rulebook-scrimmage.test.ts` covers the catalogue branches and their assist variants. `npm run check` passed 392 tests; all 272 saved Games validate and agree with the NFLRB audit.
