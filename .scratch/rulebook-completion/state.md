# Rulebook completion checkpoint

Updated 2026-12-05

## Approved decisions

For gap 3, close the Period at 0:00 even when the expiring down has an accepted defensive foul or offsetting fouls. Clash does not award an untimed scrimmage down for those foul outcomes.

For gap 4, drop separate enforcement after a standing action at 0:00. Preserve the action's result and use the standard spots for any required extra point or two-point conversion.

If a foul cancels the attempt at 0:00, retain the cancellation and close the Period. The attempt scores zero and is not replayed.

## Working state

Gaps 3 and 4 landed on main in 0be4e2c. The cancelled-attempt follow-up is implemented. The timeout validation changes from the earlier pass also share the working tree.

## Verification

Focused Rulebook tests cover accepted defensive fouls, offsetting fouls, tack-ons after standing Plays, and a required extra point or two-point conversion after a touchdown at 0:00. A complete regulation Game with boundary fouls validates and round-trips through DuckDB. Seven affected legacy Games (033, 051, 130, 188, 190, 193, and 252) translate and validate in memory without the removed corrections.

The follow-up verifies cancelled attempts at halftime and regulation expiry. Both conversion types validate and round-trip through DuckDB as zero-point Penalty Plays followed by a closing Clock Play.

## Next action

Overtime setup and outcome adjudication remain open.
