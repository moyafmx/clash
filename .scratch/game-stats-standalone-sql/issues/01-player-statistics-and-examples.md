# 01: Standalone Player statistics SQL and examples

**What to build:** Calculate completed-Game Player Game Stats directly from source tables with one runnable SQL query, and provide smaller executable SQL examples for offensive production, returns, kicking and punting, accepted penalties, and defense. Readers can inspect and reuse these calculations without installing helper views.

**Blocked by:** None (can start immediately).

**Status:** resolved

## Acceptance criteria

- [x] Deliver a complete standalone Player statistics SELECT query that uses WITH clauses for intermediate calculations. It must run directly against validated source tables, without persistent or temporary helper views, materialized statistics, or TypeScript calculation execution.
- [x] Preserve the completed-Game contract: select only Games with a final Game State, emit one Player row per member of either participating Team Roster, include zero-stat Players, preserve identifiers and deterministic ordering, and retain the provisional games-played proxy and null snaps.
- [x] Preserve all Player metric definitions and attribution, including recorded-action filtering, conversion exclusions, recovery families, signed yardage, per-action longest aggregation, and negative or zero qualifying longest values.
- [x] Retain manageable SQL source components and introduce the reusable composition mechanism needed to produce the complete query. Include only required dependencies and keep each calculation rule in one authoritative source; do not maintain divergent handwritten copies of formulas in components, generated queries, and examples.
- [x] Provide smaller standalone SELECT examples covering offense, returns, kicking and punting, accepted penalties, and defense. Examples may be grouped by metric family; document which metrics and intermediate contributions each returns. Each example must include its own required WITH dependencies and run independently against source tables without schema changes or prerequisite helper views.
- [x] Keep authored SQL components, complete generated query, runnable examples, generation tooling, usage documentation, and tests as repository files intended for version control. A reader must be able to open and execute the committed SQL outputs without first invoking a generator. Temporary files, chat-only snippets, or ignored build output do not satisfy delivery.
- [x] Document inputs, prerequisites, how to run and regenerate the query and examples, and how to interpret their outputs. Explain that calculation SELECTs return results and do not populate statistics tables automatically.
- [x] Add reproducibility checks so source changes cannot leave committed generated SQL or examples stale. Do not change football formulas merely to simplify composition.
- [x] Exercise the standalone Player query through the existing completed-Game public result seam using validated shared fixtures and real DuckDB. Test with helper views absent, compare independently expected results and TypeScript output, and retain JSON/storage round trips and stored-summary auditing.
- [x] Execute the smaller examples in real DuckDB against validated fixtures, with independently expected representative values. Cover dependency-heavy examples such as accepted-foul attribution and continuing recovery credit; do not verify examples only by checking file contents or successful parsing.
- [x] Keep existing Team calculations and project checks passing while their standalone replacement is delivered in ticket 02. Existing schema-installed views may remain temporarily for those callers until ticket 03; the new Player query and examples must not depend on them.
- [x] Follow the project's Git and local tracker policies. Include all deliverable files and this ticket's verified resolution in the same approved implementation commit.

## Scope notes

The user approved the three-ticket breakdown on 2026-12-03 and requested local ticket publication. This ticket introduces executable SQL artifacts and their verification; it does not remove schema views ahead of the Team replacement or authorize unrelated metric changes.

## Comments

- 2026-12-03: Implemented the standalone Player SELECT and five independently runnable family examples using shared query-scoped SQL composition. Authored attribution formulas, the legacy Team query, and the installed schema are unchanged. All generated SQL and its usage guide are repository files, covered by the existing generation check.
- TDD: the new completed-Game SQL test first failed after helper views were removed (`game_stat_values` absent), then passed with the self-contained query. It verifies TypeScript parity, repeated execution, JSON parsing, materialized Player rows, stored-database auditing with complete Team counterparts, and exclusion of Games without the final state.
- Verification: 53 targeted Player/offense/return/kicking/penalty/defense tests passed; three mixed-Game integration tests passed. The two new standalone tests passed again after adding previous-Play flag attribution to the penalty examples. They exercise all five example files with views absent and independently expected passing/recovery, return/recovery, kicking, penalty, and defensive values. Source, lint, type, generated-artifact, and documentation checks pass.
- Example and summary records were verified in real in-memory DuckDB. No persistent database rebuild is required by this ticket: the schema is byte-for-byte unchanged. Full integration checks and schema retirement belong to ticket 03. This resolution is prepared for the approved implementation commit; no commit was created before message approval.

- Final integration verification (2026-12-03): `npm run check` passes all 212 tests, including source, generation reproducibility, lint, TypeScript, and documentation checks. Independent Standards review: zero findings. Independent Spec review: zero findings. The integration branch is `stats-sql-integration`; commit creation awaits approval of the proposed message under the user’s Git policy. Include this ticket and its resolution in that commit.

- 2026-12-03 commit preparation: fresh `npm run check` passes all 221 tests plus source, generation, lint, type, and documentation checks against the combined SQL/guardrail working tree. Report: `tmp/test-results/2026-12-03_065337_coverage.txt`. The user requested commit and push; exact combined message/scope approval remains pending. Delivery checkboxes will be completed with the approved commit.

- 2026-12-03: The user approved the combined statistics implementation scope and exact message `refactor(stats): deliver standalone SQL and validation safeguards`, with commit and push authorized. This resolved ticket accompanies its implementation in that commit. Fresh verification remains 221 passing tests and all project checks; only delivery/checkpoint text changed afterward.
