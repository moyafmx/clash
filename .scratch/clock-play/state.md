# Clock Play checkpoint

Updated 2026-12-05

## Scope and approved decisions

- Clock is the Play Type name. Clock Play names a record of that type. Clock still means Game Clock in prose.
- Clock Events move out of preceding Plays. A Clock Play that runs out the Period owns the elapsed time from the preceding Play's running ending Clock. If an action consumes the last seconds, the subsequent boundary Clock Play starts at zero and has zero Duration.
- One Clock Play groups the Events of a single transition. Untied Q4 expiry groups End of Regulation and End of Game. Tied Q4 expiry records End of Regulation alone.
- A Clock Play belongs to a Drive when the same offensive series continues across it. Halftime, a score awaiting a free kick, and Game completion leave the Clock Play outside any Drive.
- Timeout is the only Clock action selectable by the Play Sheet.

- Q1 and Q3 record End of Quarter. Q2 records End of Half then Halftime in one Clock Play. Q4 records End of Regulation and adds End of Game when regulation decides the result.
- A live Play that reaches or crosses 2:00 keeps its Duration. The warning is instantaneous at its ending time. Between Plays, the warning owns the elapsed running time to 2:00. Neither case charges a Timeout.
- End of Overtime records OT closure even if time remains. End of Game joins it when the Game completes. A decisive OT action with time remaining preserves its stopped Clock.
- Either Team can call Timeout. Possession stays with the actual Possession Team, and the Event identifies the Team charged.

- Either Team may call Timeout with positive time remaining and an available timeout, even when the Clock is stopped. The Clock Play owns elapsed running time to the call and charges only that Team.
- Automatic boundaries already reached precede a Timeout or next action. A required untimed Conversion precedes Period closure.
- Use existing Play, Event, and Game State records. Clock Plays and Events carry no Player references or yardage. Timeout Event details identify the charged side as possessionTeam or opponent.
- The new format supersedes old records. Update the legacy translator to emit Clock Plays. Old-format records are deprecated.
- The first delivery covers stored records, validation, and explicit Rulebook transitions. Automated Timeout strategy and simultaneous choices are deferred.

- Use reliable evidence to allocate legacy runoff. If the split is ambiguous, preserve the existing elapsed-time allocation, emit the closing Clock Play at zero, and report the ambiguity.
- Use explicit legacy Timeout Team and warning timestamps. Correct documented source contradictions when supported by evidence. Fail validation on unresolved contradictions.
- A live action beginning before the two-minute warning and consuming the remainder of the Period is an impossible branch.
- Defer regeneration of the 272 legacy Games and the local database rebuild until the Rulebook is finished, particularly the overtime rules. Translator code changes remain in scope.

- Legacy Timeout timestamps repeat the prior snap. Where surrounding evidence supports it, use the next reliable same-Period Clock observation to retain the action's elapsed time and place a zero-Duration Timeout at its inferred end. Log the inference. Use distinct reliable timestamps for established runoff.
- Support recording an overtime closure when the outcome is supplied. The overtime Rulebook will decide when overtime ends. Defer translation of the seven legacy overtime warnings until those rules are settled.
- Verify with targeted translator and Rulebook cases. Cover both calling Teams, warning timing, standalone expiry with and without runoff, required Conversions, and supplied overtime outcomes.

## Working state

Implemented on main, based on 784e551. Pre-existing untracked notes, command logs, and docs/nfl/ remain outside this change.

## Progress

The [spec](spec.md) is implemented. The Rulebook emits standalone Clock Plays and supports explicit Timeout, warning, runoff, and supplied overtime closure. The translator writes the new format. The Standards and Spec reviews identified timing, halftime, and translation coverage gaps that were corrected. The timeout follow-up checks balance continuity across ordinary Plays, caps overtime balances at two, and requires two per Team when a recorded Game enters overtime.

## Verification

The repository check pipeline passed 403 tests with the timeout follow-up. Six selected legacy Games (week 1 IDs 001, 004, 008, 011, 012, and 016) translated and passed completed-Game validation in memory during the original Clock Play delivery. A constructed regulation Game including a Q3 pre-kickoff Timeout passed an in-memory DuckDB round trip.

## Deferred work

Finish overtime adjudication and the automated Timeout strategy separately. Regenerate the full legacy corpus and switch the persistent database after the Rulebook is finished.
