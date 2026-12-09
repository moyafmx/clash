# 02: Store injuries in fact_injury_players

**What to build:** Each simulated injury is stored as a row of `fact_injury_players`, one per `injury` Event, with its Weeks out. The drawn length becomes Weeks out instead of Games missed (same draw, a bye Week counts toward recovery). Rows travel in each simulated Game File's `injuries` array; the loader inserts them and replacing a League replaces them. League DEFAULT loads as it is, with no rows. Injuries are not yet carried: Players are healthy again next Game. See [spec](../spec.md), "Data model", "Storage", and "Validation" checks 1 to 4.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `fact_injury_players` is in the schema and LDM with the spec's columns, key (`league_id`, `game_id`, `play_id`), and references to `dim_games` and `dim_players`.
- [ ] Weeks out: `injury_week_start` is the Game's Week, `injury_week_end` is start plus Weeks out (not capped at 18), `total_injury_weeks` is their difference, 0 allowed.
- [ ] `sim:season` writes one row per injury Event into the Game Files; `db:rebuild` reproduces the rows from them.
- [ ] DEFAULT's Game Files load unchanged, with no rows.
- [ ] `db:validate` checks 1 to 4 pass on DEFAULT and on a simulated League.
- [ ] `npm run check:fast` passes.

## Comments
