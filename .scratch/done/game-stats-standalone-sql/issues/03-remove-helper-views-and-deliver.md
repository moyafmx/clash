# 03: Remove helper views and finish delivery

**What to build:** Initialize and use the application database without the 11 statistics helper views, while keeping the two statistics fact tables, both standalone calculation queries, and all smaller SQL examples available as tested, version-controlled project files.

**Blocked by:** 01: Standalone Player statistics SQL and examples; 02: Standalone Team statistics SQL and examples.

**Status:** resolved

## Acceptance criteria

- [x] Remove all 11 statistics helper view definitions from application database initialization and generation. The retired views are offensive_stat_credits, return_stat_credits, kicking_stat_credits, accepted_fouls, penalty_stat_credits, defense_stat_credits, team_possession_stats, team_advancement_stats, game_stat_credits, game_stat_values, and game_score_stats.
- [x] Preserve fact_player_game_stats and fact_team_game_stats and all pre-existing source tables, their constraints, and data representations. Keep exactly the three approved unassigned Team columns. Do not replace removed views with new helper tables, views, macros, or other installed calculation objects.
- [x] Retire view-installation tooling and migrate any remaining runtime, test, or documentation callers to the standalone query or example artifacts. Keep the authored SQL calculation work available through the version-controlled sources and generated outputs rather than deleting it with the views.
- [x] Prove that freshly initialized and rebuilt databases have no application statistics helper views. Test the actual application schema, not a test-only bootstrap that hides or drops views after creation. Leave database-system catalog objects untouched.
- [x] Run both complete calculation queries and every delivered SQL example successfully against a source-only database without helper views or populated summary tables. Repeated execution must not create database objects or alter source records.
- [x] Preserve full TypeScript/SQL equality, independently expected metric values, JSON/row/storage round trips, stored-database auditing, deterministic recomputation, cross-Game isolation, and Player/Team row coverage through the approved completed-Game test seam.
- [x] Ensure generated outputs are reproducible and that required checks detect stale SQL queries or examples. Include every SQL source component, complete query, smaller runnable example, generator, usage document, test, and ticket resolution in the appropriate approved implementation commits; no deliverable may exist only outside the repository or in ignored output.
- [x] Update current Markdown documentation and reference links to explain standalone WITH-based calculations, repository examples, regeneration, direct execution, and optional result materialization. Remove current claims that database initialization installs the retired helper views. Follow domain-document layering and version-history rules while preserving frozen historical records.
- [x] Run source, generation, lint, type, and documentation checks and the complete project test suite. Rebuild the local persistent database after schema changes and validate it with the existing project workflow.
- [x] Report verification scope accurately: identify in-memory fixture insertion and generated-statistics checks separately from a seed-only persistent rebuild. Claim persistent example statistics only when those rows were inserted and queried there.
- [x] Follow the project's Git and local tracker policies. Resolve this ticket with verification evidence in the same approved implementation commit; do not close or modify unrelated parent issues.

## Scope notes

This completes both selected deliverables: the complete standalone Player/Team SQL calculations and smaller executable SQL examples for reference or reuse. It adds no entity or table and does not change football formulas, Player/Team result contracts, Event rules, provisional participation, or the retained unassigned properties. Ticket publication does not start implementation.

## Comments

- 2026-12-03: Removed all 11 view definitions and their generator installation path. The application schema now installs only the six existing source tables and the two statistics fact tables. No replacement table, view, macro, or function was added. Both complete queries and all eight generated examples are unchanged from ticket 02; all authored SQL formulas and public metric contracts remain unchanged.
- TDD evidence: the new application-schema test first failed because the catalog contained the 11 helper views. It now verifies exactly eight base tables, no user functions, and exactly the three retained unassigned columns. It executes both complete queries and all eight examples twice, comparing deterministic output, object catalog, and every application table before/after. Standalone tests no longer drop or hide legacy views.
- Verification: 11 targeted standalone/schema, mixed-integration, and unassigned-contract tests pass in real in-memory DuckDB. Source, generation reproducibility, lint, TypeScript, and documentation checks pass. SQL usage, Metric Reference, logical model/version histories, and executable inventory links are updated. Generated statistics are verified through in-memory fixture databases; no persistent database changes were performed in this worktree.
- Resolution is prepared for the final approved integration commit. Root will run the complete integrated suite, rebuild/validate the persistent seed database, record exact evidence, finish the two remaining delivery checkboxes, and obtain commit-message approval under the user's Git policy. This implementation does not close or modify historical parent work.

- Final integration verification (2026-12-03): `npm run check` passes all 212 tests, including source, generation reproducibility, lint, TypeScript, and documentation checks. Independent Standards review: zero findings. Independent Spec review: zero findings. The integration branch is `stats-sql-integration`; commit creation awaits approval of the proposed message under the user’s Git policy. Include this ticket and its resolution in that commit.
- Additional source-only replay: 162 validated completed-Game fixtures produced 2,592 Player rows and 324 Team rows exactly matching TypeScript, with zero installed helper views. `db:rebuild` loaded only seeds (32 Teams, 1,664 Players, 272 Games), and `db:validate` passed. Direct persistent catalog inspection confirmed the eight original/statistics base tables and exactly the three approved unassigned Team columns; no generated statistics were inserted into the persistent database. SQL/JSON materialization tests ran in real in-memory DuckDB. Full-suite report: `tmp/test-results/2026-12-03_011500_coverage.txt`.
- All three implementation worktrees were cleaned up after final integration files were verified against their latest isolated sources. No unrelated user files or historical parent work were changed.

- 2026-12-03 commit preparation: fresh `npm run check` passes all 221 tests plus source, generation, lint, type, and documentation checks against the combined SQL/guardrail working tree. Report: `tmp/test-results/2026-12-03_065337_coverage.txt`. The user requested commit and push; exact combined message/scope approval remains pending. Delivery checkboxes will be completed with the approved commit.

- 2026-12-03: The user approved the combined statistics implementation scope and exact message `refactor(stats): deliver standalone SQL and validation safeguards`, with commit and push authorized. This resolved ticket accompanies its implementation in that commit. Fresh verification remains 221 passing tests and all project checks; only delivery/checkpoint text changed afterward.
