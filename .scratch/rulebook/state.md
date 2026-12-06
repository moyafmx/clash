# Rulebook checkpoint

Updated 2026-12-05

## Scope and approved decisions

The [spec](spec.md) and [Rulebook design](../../docs/design/RULEBOOK.md) define the regulation scope. Overtime, Team-requested timeouts, and between-Play timing simulation are deferred. Ask before changing the stored data model. The shared [Event interpretation](../rulebook-event-interpretation/spec.md) is the only grammar for each migrated branch, in both the Rulebook and record validation.

## Working state

Committed on main on 2026-12-05, with the user's approval. Every ticket and the spec are resolved. Unrelated untracked work stays out of the commit: `docs/nfl/`, the other `.scratch/` folders, and the `git-commands.log` files.

## Progress

- Tickets 01–10 resolved. The shared Event interpretation is the only action grammar.
- NFLRB audit (`nflrb-audit.md`): all 43,090 regulation actions agree. Legacy-data errors were fixed in the translator or in `scripts/legacy-translation/legacy-corrections.ts`. Rulebook gaps were fixed: the 4-3-2(a) out-of-bounds restart, fouls during an extra point or two-point conversion (11-3-3), enforcement after a score (14-2-3), and the `spotFoul` re-kick rejection (14-5-2).
- New enforcement value `kickEndOrFoulSpot` (9-5-1-Item 4).

## Verification

`npm run check` passed 392 tests; the added coverage test passed afterwards. Retranslation, `db:rebuild`, and `db:validate` passed.

## Next action

None pending. Out of scope: overtime, Team timeouts, between-Play timing, untimed downs, and enforcement at 0:00.
