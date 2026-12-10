# 02: Standalone Team statistics SQL and examples

**What to build:** Calculate completed-Game Team Game Stats directly from source tables with one runnable SQL query, and provide smaller executable examples for scoring, first downs and down efficiency, two-point conversions, Drives, and possession time. Reuse the Player ticket's SQL composition mechanism and applicable metric source components.

**Blocked by:** 01: Standalone Player statistics SQL and examples.

**Status:** resolved

## Acceptance criteria

- [x] Deliver a complete standalone Team statistics SELECT query using WITH clauses. It must run directly against validated source tables without persistent or temporary helper views, materialized statistics, or TypeScript calculation execution.
- [x] Reuse the SQL source components and composition mechanism established in ticket 01. Keep shared calculation rules authoritative rather than duplicating formulas across Player queries, Team queries, and examples.
- [x] Preserve exactly two Team rows per completed Game, home-then-away ordering within deterministic Game order, identifiers, Week, opponent, final and Period scores, all shared totals, derived totals, longest values, and Team-only metrics.
- [x] Preserve the current reduced unassigned contract: only unassigned_penalties, unassigned_penalty_yards, and unassigned_safeties are stored and returned, each a nonnegative nonnull integer. Keep them in the existing Team statistics table and result shape; add no separate unassigned table or replacement properties.
- [x] Preserve assigned-plus-unassigned reconciliation for the three retained metrics, assigned-only totals for other shared additive metrics, and existing qualifying longest maxima. Do not reintroduce the 66 removed properties.
- [x] Preserve the agreed Event-based formulas and exceptions, including first-down and replay rules, observable penalty awards, receiving-Team kickoff time, continuation Clock accounting, cancelled-action elapsed time, and partial closing-sequence scoring behavior.
- [x] Provide smaller standalone SELECT examples covering Team scoring, advancement and down efficiency, two-point conversions, Drives, and possession time. Each example must include its required WITH dependencies and execute independently against source tables without installing database objects. Shared metric examples from ticket 01 remain reusable and need not be duplicated.
- [x] Keep authored SQL components, the complete generated Team query, runnable examples, tooling updates, documentation, and tests in the repository for version control. Committed SQL outputs must be directly executable without a generation step at use time; temporary or ignored artifacts are insufficient.
- [x] Extend usage and generation documentation to identify the Team query and examples, their prerequisites and output meanings. Keep source/generated/example distinctions clear and describe SELECT results separately from materialization into fact tables.
- [x] Extend reproducibility checks to the Team query and examples and preserve independent SQL calculations rather than delegating them to TypeScript.
- [x] Verify the standalone Team query with helper views absent through the approved completed-Game result and real DuckDB/JSON storage seam. Compare independent expectations and TypeScript results for mixed Games, both retained unassigned outcomes and named credit, negative longest cases, cancelled action, penalties, and continuation/Period Clock boundaries.
- [x] Execute the smaller Team examples against validated fixture data in real DuckDB and verify representative expected values. Preserve deterministic recomputation, Game isolation, full roster/Team coverage, and stored-summary auditing.
- [x] Keep the standalone Player query, examples, and required project checks passing. Schema-installed views may remain only for the final retirement in ticket 03; neither standalone calculation nor any delivered example may require them.
- [x] Follow the project's Git and local tracker policies. Include all deliverable files and this ticket's verified resolution in the same approved implementation commit.

## Scope notes

The blocker is the reusable SQL composition mechanism and shared source components from ticket 01. Database view removal is deliberately deferred until both complete replacements are available. This ticket does not change Player/Team metric definitions, TypeScript/SQL/JSON contracts, Event validation, or the three-column unassigned decision.

## Comments

- 2026-12-03: Implemented the standalone Team SELECT with the shared SQL composer and existing authoritative components. Added generated scoring, advancement (including two-point), and possession (including Drives) examples, plus direct-execution and regeneration documentation. No authored football formulas, public TypeScript/JSON contracts, or schema-installed views changed in this ticket.
- TDD evidence: the no-view Team contract test first failed because game_score_stats was absent, then passed with query-scoped dependencies embedded. The Team-example test first failed on the missing scoring example, then passed with all three generated example files.
- Verification: five standalone Player/Team/example tests pass, including 13 varied completed-Game records and two-Game isolation without helper views; 40 targeted completed-Game, integration, advancement, possession, penalty, and reduced-unassigned tests pass. Source, generation, lint, TypeScript, and documentation checks pass. In-memory DuckDB tests execute both SQL calculators, JSON/storage round trips, and the stored-database audit. No persistent database was changed.
- The implementation is prepared for integration and the final approved commit under the user's Git policy. Ticket 03 will remove legacy view installation and the temporary view-removal setup used to prove these standalone queries already work without helper views.

- Final integration verification (2026-12-03): `npm run check` passes all 212 tests, including source, generation reproducibility, lint, TypeScript, and documentation checks. Independent Standards review: zero findings. Independent Spec review: zero findings. The integration branch is `stats-sql-integration`; commit creation awaits approval of the proposed message under the user’s Git policy. Include this ticket and its resolution in that commit.

- 2026-12-03 commit preparation: fresh `npm run check` passes all 221 tests plus source, generation, lint, type, and documentation checks against the combined SQL/guardrail working tree. Report: `tmp/test-results/2026-12-03_065337_coverage.txt`. The user requested commit and push; exact combined message/scope approval remains pending. Delivery checkboxes will be completed with the approved commit.

- 2026-12-03: The user approved the combined statistics implementation scope and exact message `refactor(stats): deliver standalone SQL and validation safeguards`, with commit and push authorized. This resolved ticket accompanies its implementation in that commit. Fresh verification remains 221 passing tests and all project checks; only delivery/checkpoint text changed afterward.
