# 08: Penalty adjudication

**What to build:** Apply recorded penalty dispositions to supported scrimmage and kick branches while preserving the action history.

**Blocked by:** [05: Kickoff and Onside Kick returns](05-kickoff-and-onside-returns.md), [06: Punt outcomes](06-punts.md), [07: Field Goal outcomes](07-field-goals.md)

**Status:** resolved

- [x] Cover before-snap and live-ball acceptance, declines, mixed dispositions, known and unknown offsetting, cancelled action, tack-on, and post-turnover enforcement.
- [x] Cover each supported Foul Name in applicable represented contexts. Cite the NFLRB rule for the spot, score, and Down effects, including replay, automatic first down, and loss of Down.
- [x] Apply the accepted flag association when ambiguous and derive the spot from signed flag Event Yards when required. Keep signed enforced yards on the acceptance Event and use them once.
- [x] Preserve recorded and cancelled Events and approved separate Play boundaries. Exercise every penalty branch and round-trip representative spot-foul and split enforcement records through DuckDB.
- [x] Migrate historical and effective Event interpretation, accepted-flag association, and enforcement groups into the shared module. Both public seams must agree on which action results survive and which Plays own the Events. The Rulebook applies the enforcement awards and Down effects.


## Comments

Done in this pass. All rules come from the NFLRB text; the 272 saved Games were used only for record shapes.
- Shared module: `penaltyEventNames`, `foulingTeam`, `associateAcceptedFlag`, `checkPenaltyOutcomes`, and `keepsDownForDefense` (14-1-2-Item 5). Record validation now uses the shared association and outcome rule.
- Rulebook `adjudicatePenalties` covers:
  - before-snap fouls, including the free-kick replay;
  - cancelled actions;
  - known and unknown offsetting;
  - declines;
  - decline plus acceptance, with `acceptedFlagIndex` for real ambiguity;
  - tack-on, with `enforcementInitialState`;
  - post-turnover enforcement.
- Down effects follow 14-1-2-Items 1–8.
- `test/rulebook-penalties.test.ts` covers every supported Foul Name for each side at both seams, with a DuckDB round-trip of split tack-on enforcement.

Still open:
1. **Needs info:** spot-foul enforcement. The Rulebook needs the foul spot on `flag.eventYards` (spec Q9). The parser and the SQL check both require null today, so this is a stored-model change awaiting the user's approval. The Rulebook rejects new `spotFoul` acceptances until then. The DuckDB spot-foul round-trip waits on the same change.
2. Not yet specified: fouls during a Try (11-3-3), enforcement after a score, the Period-extension untimed down (4-8-2), and kick-specific choices such as re-kick versus end-of-run enforcement on a kicking-team foul. Each is rejected with its rule cited.
3. The enforcement record grouping check, `hasAttachedEnforcement` in `src/play-types.ts`, has not yet moved to the shared module.

Resolved 2026-12-05 after the user approved Q9:
- A flag's Event Yards now record the foul spot for an accepted `spotFoul`. The value is the signed distance from the action's starting spot, toward the goal of the flag's Possession Team. Every other flag keeps null.
- The parser and the SQL row check allow the value. Batch validation requires it exactly where the accepted outcome is a spot foul; that is `checkFlagLocations` in the shared module.
- `spotFoulYardsToGoal` (shared) computes the enforced spot. Both the Rulebook and the validator's Penalty Play Yard Gain check use it.
- The Rulebook enforces spot fouls in three cases:
  - with the action cancelled;
  - with the action standing;
  - with return Events after the foul cancelled, such as a block in the back on a punt or interception return.
- `hasAttachedEnforcement` moved to the shared module. A test checks that the Rulebook's separate enforcement Plays satisfy it.
- The legacy translator places each saved spot foul the official penalty distance from the legacy next spot. All 264 were located that way; none fell back to the enforcement base. All 272 Games retranslate and validate, the database was rebuilt, and `db:validate` passes.
- Verification: `npm run check` passed 384 tests, and the corpus check passed.

Still rejected, each with its rule cited:
- fouls during a Try (11-3-3);
- enforcement after a score;
- the Period-extension untimed down (4-8-2);
- enforcement after the last Play of a Period, which conflicts with the rule that no Play may start at 0:00;
- spot fouls on free kicks;
- a spot foul that cancels a return touchdown (5 saved actions).
