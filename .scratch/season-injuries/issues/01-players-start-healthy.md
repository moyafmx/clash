# 01: Every Player starts the Season healthy

**What to build:** Remove the Season-start injury status. Players no longer carry a fixed injured/healthy attribute for the Season: it leaves the Player seed data, the Player table in the schema and logical data model, and the Player type. Depth Charts include every Player, so the three Players now marked injured (Aaron Donald, Brian Branch, Kerby Joseph) can play. See [spec](../spec.md), "Season-start injury status removed".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The Player seed data, schema, LDM, and Player type no longer have an injury status.
- [ ] Depth Charts include every Player on the Team Roster.
- [ ] `db:rebuild` and `db:validate` pass.
- [ ] `npm run check:fast` passes.

## Comments
