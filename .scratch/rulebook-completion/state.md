# Rulebook completion checkpoint

Updated 2026-12-05

## Approved decisions

For gap 3, close the Period at 0:00 even when the expiring down has an accepted defensive foul or offsetting fouls. Clash does not award an untimed scrimmage down for those foul outcomes.

For gap 4, drop separate enforcement after a standing action at 0:00. Preserve the action's result and use the standard spots for any required extra point or two-point conversion.

If a foul cancels the attempt at 0:00, retain the cancellation and close the Period. The attempt scores zero and is not replayed.

For overtime, derive each Team's possession opportunities from the recorded overtime Plays, following the precedent of deriving the second-half kicker from the recorded opening Kickoff. Use the record as the source when adjudicating one Play at a time and when reloading a Game. Do not add possession-opportunity fields to the stored Game State.

## Working state

Gaps 3 and 4 landed on main in 0be4e2c. The cancelled-attempt follow-up landed in fa52413. Gaps 5 and 6 are implemented in the working tree alongside the earlier timeout validation changes.

## Verification

Focused Rulebook tests cover accepted defensive fouls, offsetting fouls, tack-ons after standing Plays, and a required extra point or two-point conversion after a touchdown at 0:00. A complete regulation Game with boundary fouls validates and round-trips through DuckDB. Seven affected legacy Games (033, 051, 130, 188, 190, 193, and 252) translate and validate in memory without the removed corrections.

The follow-up verifies cancelled attempts at halftime and regulation expiry. Both conversion types validate and round-trip through DuckDB as zero-point Penalty Plays followed by a closing Clock Play.

The full repository check passed 414 tests. Overtime Game tests cover the toss and opening setup, timeout limits, an opening score and response, a deciding turnover after reload, the opening-possession safety, a recovered onside kick, and a tie after between-Play expiry. Complete examples round-trip through DuckDB. All 13 legacy overtime Games validated in memory with all seven overtime warnings retained.

## Next action

The translator now awards possession after a turnover on downs before recording a Timeout. Games 021, 037, 118, 179, and 259 now validate. Game 164's warning and next snap share the corrected stopped Clock after the field goal. All 272 legacy Games now translate and validate in memory. The persistent data and database have not been rebuilt.
