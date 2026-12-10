# 01: Give every Team its Conference and Division

**What to build:** Add `conference` and `division` to `data/teams.json`, `dim_teams`, the `Team` type, and its row parsing, using the alignment in the spec. The schema allows only the listed values, and a check confirms every Conference and Division pair has four Teams. Update the LDM and the conceptual model. See [spec](../spec.md), "Teams".

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] All 32 Teams carry the spec's Conference and Division; other values are rejected.
- [x] A test proves each Conference and Division pair has exactly four Teams.
- [x] `npm run check:fast` passes; `db:rebuild`, `sim:season -- --league SIM1 --seed 1`, and `db:validate` pass.

## Comments

**2026-12-09, implementation.** `Team` gains `conference` (`AFC`/`NFC`) and `division` (`NORTH`/`SOUTH`/`EAST`/`WEST`), parsed by `parseTeam` and checked in `dim_teams`. `data/teams.json` carries the spec's alignment. LDM 0.67 and conceptual model 0.40 updated; Team fixtures in tests gain the two fields.

Assumptions: the four-Teams-per-Division rule is tested on the seed data only, not enforced in the schema or `db:validate`, because test databases hold partial Team sets. The real database is rebuilt and validated once, after ticket 03; this ticket was checked with `db:rebuild` + `db:validate` on a scratch copy.

Verified: `npm run check:fast` passes (336 run, 0 failures); Team-related DB tests pass.

