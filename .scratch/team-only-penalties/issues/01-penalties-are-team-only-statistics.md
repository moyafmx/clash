# 01: Penalties are Team-only statistics

**What to build:** Count penalties only for Teams, as the NFL does. Team Game Stats keep `penalties` and `penalty_yards` with every accepted foul against the Team, whoever committed it. Player Game Stats no longer have `penalties` or `penalty_yards`, and Team Game Stats no longer have `unassigned_penalties` or `unassigned_penalty_yards`. Event recording is unchanged: flags still name the fouling Player, or none for a Team foul.

With no Player-level penalty statistics there is no Team-versus-Player split, so the "unassigned" statistics concept is removed everywhere: generator, evidence catalogue and reachability witness, schema contract, glossary, and docs.

Rationale: the NFL Guide for Statisticians records "a penalty and penalty yardage ... against the offending team" and keeps no individual penalty statistic. Dropping the Player split removes the last unassigned metrics and their supporting machinery.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Player Game Stats (type, parser, row mapping, schema, JSON) have no penalty properties; Team Game Stats keep `penalties` and `penalty_yards` and have no unassigned properties.
- [x] TypeScript and SQL calculations credit penalties to Teams only and agree; Team penalty totals for the 272 loaded games equal the current `database/team-game-stats.json` values.
- [x] No "unassigned" statistics vocabulary remains in code, tests, generated artifacts, contracts, glossary, or current docs; the glossary lists it under _Avoid_ so `npm run check:docs` enforces this.
- [x] `npm run check` and `npm run db:validate` pass after rebuilding the schema and reloading the 272 games.

## Comments

- 2026-12-03: Implemented. Penalties are Team-only; the `unassigned_` columns, Player penalty columns, reachability evidence, and schema-contract column families are gone, and the glossary lists "unassigned" under _Avoid_. A Player named on an accepted foul still counts as playing (`games_played`), so no Player-game changed. After rebuilding and reloading the 272 games, all 544 Team rows match the previous `database/team-game-stats.json` penalties and penalty yards (2,984 penalties, 23,641 yards), all 28,288 Player rows keep their `games_played`, `npm run check` passes (219 tests), and `npm run db:validate` passes.
