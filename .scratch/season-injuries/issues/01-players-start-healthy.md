# 01: Every Player starts the Season healthy

**What to build:** Remove the Season-start injury status. Players no longer carry a fixed injured/healthy attribute for the Season: it leaves the Player seed data, the Player table in the schema and logical data model, and the Player type. Depth Charts include every Player, so the three Players now marked injured (Aaron Donald, Brian Branch, Kerby Joseph) can play. See [spec](../spec.md), "Season-start injury status removed".

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Player seed data, schema, LDM, and Player type no longer have an injury status.
- [x] Depth Charts include every Player on the Team Roster.
- [x] `db:rebuild` and `db:validate` pass.
- [x] `npm run check:fast` passes.

## Comments

**2026-12-09, implementation.** Dropped the injury status from `data/players.json` (1664 Players), `dim_players`, the LDM and conceptual model, `Player`, and the row mapping. Depth Charts rank the whole Team Roster. Test fixtures lose the field; the schema hash in the statistics contract is updated. Verified: `npm run check:fast` (458 tests, 0 failures), `db:rebuild` and `db:validate` pass.
