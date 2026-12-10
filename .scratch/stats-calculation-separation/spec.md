# Separate statistics representation from calculation

Status: resolved

## Problem Statement

The statistics feature is difficult to analyze and modify because representation, calculation, artifact generation, and verification are coupled. The development generator owns metric types, parsing, row mappings, schema columns, calculation SQL, executable examples, and documentation. Large embedded source strings obscure the implementation. Several calculation modules independently interpret the same Event history, and some new tests repeat existing integration checks.

The user wants Player Game Stats and Team Game Stats to remain durable data structures that any compatible calculation implementation can produce. Replacing the complete metrics calculation implementation must not require replacing the stored representation, its parsers, or its storage tooling. Currently, database validation directly imports the concrete TypeScript calculator to recompute stored summaries. Generated representation code also contains calculation helpers, and the representation field selection depends on calculation reachability evidence.

## Solution

Separate the stable statistics representation from replaceable calculation implementations. Keep the existing completed-Game calculation interface and current results while simplifying the implementation behind it. Make types, parsers, row mappings, JSON representations, schema definitions, and structural storage checks usable without loading or executing any calculator.

Keep formula auditing as an explicit operation that compares stored summaries with results from a selected calculation implementation. Preserve the existing comprehensive validation workflow by composing structural checks and formula auditing at its caller. Use the existing SQL implementation to demonstrate replacement without altering the representation.

Make development tooling distinguish representation generation from calculation SQL composition. Keep authored calculation rules readable, concentrate repeated football interpretation within the TypeScript implementation, and remove redundant verification code while preserving distinct behavioral guarantees.

## User Stories

1. As a maintainer, I want Player Game Stats to have a stable representation, so that replacing calculation logic preserves existing consumers.
2. As a maintainer, I want Team Game Stats to have a stable representation, so that stored Team summaries survive a calculation rewrite.
3. As a calculation author, I want to depend on the statistics types without importing the current calculator, so that I can build a replacement independently.
4. As a data consumer, I want to parse statistics without loading football calculation logic, so that representation remains independently usable.
5. As a data consumer, I want JSON properties and SQL columns to retain their names and meanings, so that existing data remains readable.
6. As a database maintainer, I want to create the existing tables without a calculator, so that storage initialization remains independent.
7. As a database maintainer, I want to validate structure and relationships without recomputing metrics, so that I can inspect stored summaries independently of their producer.
8. As an operator, I want an explicit formula audit, so that I can detect stored values that disagree with a chosen calculator.
9. As an operator, I want the comprehensive validation command to continue detecting incorrect summaries, so that separation does not silently weaken verification.
10. As a calculation author, I want the existing completed-Game input and Player/Team output contract, so that callers do not learn implementation internals.
11. As a maintainer, I want a real replacement demonstration using the independent SQL calculation, so that replaceability is verified rather than asserted.
12. As a maintainer, I want representation generation to work without calculation generators, so that changing one implementation does not disturb data definitions.
13. As a contributor, I want tooling names to distinguish artifact generation from Game statistics calculation, so that I can find the operation I need.
14. As a contributor, I want substantial SQL rules in readable SQL sources, so that I can inspect and edit them without decoding TypeScript strings.
15. As a contributor, I want readable generation templates, so that I can review emitted TypeScript behavior alongside its source.
16. As a maintainer, I want continuation and linked enforcement facts interpreted consistently, so that Clock and punt calculations agree.
17. As a maintainer, I want shared recorded movement facts interpreted consistently, so that recovery changes do not require parallel fixes across metric families.
18. As a maintainer, I want distinct credit policies preserved, so that shared movement interpretation does not turn a sack into a rushing attempt.
19. As a reviewer, I want tests to assert independent expected values, so that agreement between two implementations cannot hide a shared mistake.
20. As a reviewer, I want each test to protect an identifiable behavior, so that duplicate integration checks do not obscure coverage.
21. As a data consumer, I want zero-stat Players, ordering, and completed-Game filtering preserved, so that refactoring changes no observable calculation behavior.
22. As a maintainer, I want schema safeguards and Unassigned Team Credit evidence preserved, so that simplification does not reintroduce unsupported storage.
23. As a reviewer, I want representation changes distinguished from calculation changes, so that a formula rewrite cannot silently alter stored data.
24. As a contributor, I want a short explanation of ownership and verification, so that I can identify what must change for a representation change versus a calculation change.

## Implementation Decisions

1. Freeze the externally visible Player Game Stats and Team Game Stats representation at the approved baseline. Preserve all fields, domain types, identifiers, property names, SQL column names, keys, nullability, integer ranges, sign constraints, and row mappings. Preserve gamesPlayed as zero or one, nullable snaps as currently represented, and the six Team score properties. No data migration is required or authorized.
2. Preserve the eight existing application tables and their constraints. Add no tables, views, macros, functions, or installed calculation objects. Retain exactly the three approved unassigned Team columns for penalties, penalty yards, and safeties. The approved database-object contract remains independent of code generation.
3. Make the statistics representation module the owner of types, structural parsing, serialization, and storage shape. Calculators depend on this module. The representation module must not depend directly or transitively on a concrete calculator, metric credits, Event movement interpretation, aggregation policies, or calculation SQL composition. Existing domain types remain shared inputs where needed.
4. Preserve existing public imports for the statistics model and row conversion functions. Internal implementation files may move, but consumers must not import a calculator to access a type or parser. Migrate internal callers and remove superseded mixed-purpose helpers in the same change.
5. Separate metric shape metadata from calculation policy. Names, columns, representation kinds, and explicit presence of stored unassigned fields belong to the representation contract. Action grouping, longest aggregation, derived formulas, credit allocation, and participation calculation belong to calculation. A shared name alone does not make a formula representation metadata.
6. Retain one authoritative catalog for repeated representation declarations where it prevents duplication. Its inputs must be sufficient to generate the stable types, parsers, mappings, schema columns, and representation documentation without importing calculation code or fixture registries. Reachability evidence verifies exceptional fields against the approved representation; it must not implicitly select or expand the stored shape.
7. Give representation generation and calculation SQL composition separately runnable, accurately named entry points. A combined project check may invoke both. Calculation-only changes must not change representation artifacts. Representation generation must work when the current calculation implementation and its generation entry point are unavailable.
8. Replace giant escaped source strings with readable source or templates where generation remains useful. Keep substantial authored SQL queries and aggregation rules in SQL sources. TypeScript may substitute catalog-driven projections and compose query dependencies. Avoid a new template language or general framework; retain the small existing composition mechanism where it earns its keep.
9. Keep both independently authored calculation implementations. Preserve the complete standalone Player and Team SELECTs and all eight runnable SQL examples as tracked, directly executable outputs. Generated duplication required for independent execution remains acceptable. Calculation SQL generation must not execute or translate the TypeScript football calculator.
10. Keep calculateGameStats as the public TypeScript calculation seam. Preserve its current synchronous behavior, validated completed-Game inputs, roster coverage, result fields, deterministic ordering, incomplete-input rejection, and formulas. Define its shared input and result contract without deriving types from a concrete validation or calculation function. Do not expose metric credits or intermediate movement records through that public interface.
11. Keep structural stored-summary validation independent of calculation. It checks existing parsers, keys, identities, participating Teams and Players, completion requirements, and complete roster/Team coverage when any summary exists. Games without summaries remain valid. Reconcile structural relationships without running formula derivation. Do not relax existing field-level constraints or replace source Game-record validation.
12. Separate formula recomputation from structural validation. A formula audit compares the complete stored result set with results supplied through the calculation seam. Select or supply the calculation at the composition point rather than importing the concrete TypeScript implementation inside representation or structural storage validation. Do not silently skip formula auditing in the comprehensive validation workflow.
13. Preserve the current comprehensive database audit through explicit composition of source-record validation, structural summary validation, and formula comparison. A clearly named structural operation remains independently callable. Existing command users retain equivalent corruption detection without needing to understand internal implementation choices.
14. Demonstrate substitution with the existing real SQL calculation and unchanged result types, row parsers, schema, and structural checks. A test adapter may handle DuckDB execution and asynchronous orchestration without changing the synchronous public TypeScript calculator. Do not force both implementations into identical execution mechanics or add a runtime plugin registry, configuration system, or inheritance hierarchy.
15. Concentrate cross-Play chronology interpretation within the TypeScript calculation implementation. Reuse verified continuation links, linked penalty enforcement, effective Clock starts, and following awards where their meanings match. Preserve copied continuation Game States and Drive grouping. Share neutral record facts with source validation only where dependencies remain one-way; never make record validation depend on statistics calculation.
16. Concentrate repeated within-Play movement facts where offensive, advancement, and defensive calculations genuinely share them. Retain separate metric policies, conversion exclusions, sack handling, tackler attribution, and first-down award decisions. Private implementation composition must reduce repeated decisions rather than add shallow forwarding modules.
17. Preserve locality by keeping calculation-only details private to the replaceable implementation. Replacement must not require knowledge of its credit rows, helper ordering, internal state machines, or generator conventions. Evaluate depth by the knowledge removed from callers rather than file or line count alone.
18. Consolidate repeated parity, JSON, materialization, and audit setup around existing shared verification. Remove the redundant two-Game isolation test when the broader existing test covers the same guarantees. Run shared reachability fixtures once per witness while asserting every associated property. Retain distinct completed-Game filtering, independent example expectations, and no-mutation checks.
19. Keep structural contract tests separate from formula correctness tests. A calculator rewrite may change the latter implementation without changing the former expectations. Preserve schema negative regressions and independent expectations; do not generate expected schema objects or metric results from the implementation being checked.
20. Document representation ownership, calculation ownership, generation commands, and the distinction between structural checks and formula audits. Respect existing terminology and ADR decisions. Update affected instructions and examples alongside the implementation. Do not change domain meaning or reopen stored Play grouping decisions during this refactor.

## Testing Decisions

- Test behavior through the highest existing seams. Use calculateGameStats for TypeScript calculation behavior and existing row parsers and real DuckDB storage operations for representation. The formula audit consumes the same completed-Game result contract. Avoid new test-only seams for individual credit helpers.
- Reuse the established completed-Game fixture builders, independent expected metric assertions, real DuckDB comparisons, JSON round trips, source-record checks, and schema negative regressions. Construction must continue validating Event grammar and Clock continuity.
- Establish a fixed representation contract independent of the current calculator and generator. Verify complete field sets, types, keys, nullability, ranges, and SQL/JSON mappings against approved baseline expectations. Include existing rows produced before the refactor; do not use a newly generated snapshot as the sole compatibility oracle.
- Prove representation independence in an isolated check. Make the concrete TypeScript calculation modules and calculation-specific generation unavailable, then load and typecheck representation consumers, generate representation artifacts, parse baseline summaries, create the unchanged schema, and perform JSON/storage round trips and structural validation. Inspect actual import behavior as well as type dependencies. Restore the normal environment afterward; no tracked calculation files need to be deleted.
- Prove replacement through the real SQL implementation. Produce summaries for validated fixtures, parse and store them using unchanged representation code, and run structural validation and the composed formula audit with the SQL calculation selected. The replacement check must succeed without the current TypeScript metric implementation. A stub returning arbitrary arrays is insufficient evidence.
- Prove structural and formula responsibilities independently. A deliberately altered metric that remains structurally valid and preserves required relationships passes structural validation but fails formula auditing. Invalid types, missing fields, unsupported nulls, invalid identities, incomplete coverage, and unsupported schema objects still fail structural checks without any calculator.
- Preserve comprehensive-audit regression coverage. Existing command-level validation must still reject incorrect materialized summaries, missing counterpart summaries, and invalid source Game records. Separation must not turn a successful structural check into a claim of formula correctness.
- Verify unchanged calculation behavior across representative mixed Games and established edge cases: cancelled Events, signed and negative longest values, own-Team recovery, sacks, blocked kicks, continuation Fumbles, separate enforcement, replayed Downs, conversion exclusions, Period expiry, stopped overtime, and receiving-Team kick time.
- Retain independent expected values alongside TypeScript/SQL parity. Repeated query execution must leave all source tables and database objects unchanged. Both complete queries and every smaller example must execute without helper objects.
- Check reproducibility of representation artifacts separately from calculation artifacts. A representative calculation-only edit must not regenerate or alter representation outputs. Keep stale-output detection in the existing full project check.
- Compare the final diff and tracked TypeScript counts with the baseline, separating handwritten runtime code, generated code, tooling, and tests. Report deletions and any justified additions. No arbitrary LOC target or runtime performance claim is required.
- Run the relevant focused checks during implementation, then the complete existing project check before reporting completion. Rebuild a persistent database only if the implementation actually changes schema source or seed inputs under project policy, and distinguish seed loading from generated Game examples.

## Out of Scope

- Adding, deleting, renaming, or changing the meaning of statistics fields.
- Changing football formulas, participation assumptions, roster ownership rules, or the provisional null snaps representation.
- Removing either independent calculation implementation or the approved standalone SQL examples.
- Replacing the current calculation algorithms with a newly designed engine in this change. The work enables replacement and proves it with the existing SQL implementation.
- Adding calculation provenance, algorithm versions, or new metadata to stored summaries.
- Adding database objects, migrations, dynamic implementation loading, a dependency-injection framework, or remote calculation infrastructure.
- Implementing simulation generation, Play Sheet selection, Rulebook adjudication, or new recorded Play and Event behavior.
- Rewriting unrelated record validators or deleting safeguards merely to meet a line-count target.
- Committing or pushing this spec, starting implementation, or changing historical resolved tickets without a subsequent request.

## Further Notes

The user confirmed the proposed separation on 2026-12-03: retain the existing calculation seam, make representation and structural storage validation independent, audit formulas separately, and demonstrate replacement with the existing SQL calculation.

The reference baseline is commit `5332677a3e3c622af8033debb92ffbb549051228`. At that point, tracked TypeScript contains 4,520 runtime lines, 814 development-script lines, and 8,778 test/fixture lines. Runtime includes 1,362 generated metric lines. These are physical lines including comments, blank lines, and embedded SQL, not measures of algorithmic complexity.

Relevant prior art includes `src/game-stats.ts`, `src/model.ts`, `src/rows.ts`, `src/db-validation.ts`, `scripts/generate-game-stat-metrics.ts`, and `test/support/game-stats-db.ts`. The duplicated isolation scenarios are in `test/standalone-team-sql.test.ts` and `test/game-stats-integration.test.ts`. Existing requirements remain in `.scratch/game-stats/spec.md` and `.scratch/game-stats-standalone-sql/issues/`. The safeguard scope is recorded in `.scratch/agent-guardrails/state.md`.

The primary acceptance criterion is replaceability with an unchanged data representation. Fewer repeated decisions and clearer ownership matter more than moving code into additional files. The implementation must finish with a working representation module, the existing calculations, and a verified replacement path; temporary compatibility scaffolding is not a deliverable.

## Comments

**2026-12-09.** Resolved. Tickets 01 to 06 are all resolved and their work landed in `11884e5` (refactor(stats): separate representation from calculation); the spec's status was not updated then. No further work.
