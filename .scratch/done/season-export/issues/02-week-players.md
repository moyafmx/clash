# 02: Each Week's Players: Player Game Stats and Player Injuries

**What to build:** each Week of the Season Export gains a `players` section `{ player_game_stats, player_injuries }`, beside its `teams` and `games` sections, not nested in them. Its rows use the table columns minus `league_id`, `season_id`, and `week`. Both lists keep only the export's Positions (QB, RB, WR, TE, K) and are sorted by `player_id`. See `.scratch/done/season-export/spec.md`.

**Blocked by:** 01

**Status:** resolved

- [x] `player_game_stats` holds only Players with at least one snap that Week. The rows keep the Sideline Stats columns, and there is no separate Sideline Stats list.
- [x] `player_injuries` holds each Player Injury in effect that Week (`injury_week_start ≤ week ≤ injury_week_end`), repeated unchanged in every such Week.
- [x] Fast tests cover:
  - an Injury spanning several Weeks;
  - an Injury whose last Week is past Week 18;
  - an injured Player who still plays, appearing in both lists;
  - a filtered-out Position (for example OL) appearing in neither list;
  - a Player with no snaps being left out.
- [x] `npm run check:fast` passes.
- [x] If ticket 03 is already done, resolve the spec as described in `docs/agents/issue-tracker.md`, and confirm with a seed-1 run that the file is about 20 MB.

## Comments

Done: each Week's `players` section. Fast tests cover a multi-Week Injury, one past the last Week, an injured QB who still plays, a filtered left tackle, and a WR with no snaps. Resolved the spec with 03.
