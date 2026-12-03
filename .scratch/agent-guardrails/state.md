# Agent guardrails checkpoint

Updated: 2026-12-03

## Scope and approved decisions

Implement the three approved retrospective recommendations: an independent approved database-object contract; validated reachability evidence for exceptional stored metrics; and durable feature checkpoints. Preserve metric calculations, the eight application tables, and the three unassigned Team columns. Existing standalone SQL work is already in this working tree and must be preserved.

## Working state

- Branch: `stats-sql-integration`.
- Baseline: `43b17d461990af491310a972087f2083c99311b0`.
- Earlier uncommitted work: the three standalone SQL tickets, both complete queries, eight examples, view removal, and their docs/tests. See the adjacent standalone-SQL feature tickets.
- Unrelated files to preserve: the GitHub-attribution scratch directory and the user's design notes.

## Progress

- Database contract: implemented in `database/contracts/schema.json`, independent of schema generation. The real-DuckDB test checks objects across application schemas and the three protected unassigned columns; it rejects unwanted views, tables, macros, columns, and objects hidden in another schema.
- Reachability evidence: implemented in `scripts/game-stat-reachability.ts`, generated into the Metric Reference and exercised by `test/metric-reachability.test.ts` with valid shared fixtures, independent expected values, SQL, and JSON/storage round trips.
- Checkpoint workflow: implemented in `docs/agents/feature-checkpoints.md`, with one AGENTS pointer and current checkpoints for this feature and the pending standalone-SQL work.

## Verification

- Targeted schema/witness tests: 10 pass. Deliberately assigning the safety witness to penalties fails its independent expected-credit assertion; the catalog was restored afterward.
- Negative tests first exposed that other-schema objects escaped a main-only guard; the guard now rejects them. Final `npm run check` passes all 221 tests after that fix, plus source, generation reproducibility, lint, type, and documentation checks. Report: `tmp/test-results/2026-12-03_013939_coverage.txt` and its JUnit XML companion. This supersedes the earlier 219-test run.
- Standards and Spec reviews found no code defects. Both focused follow-up reviews accepted the namespace fix; their requested handoff cleanup is satisfied by this updated checkpoint.
- Read-only inspection of the persistent local DuckDB database also passes the independent schema contract; no persistent data or schema was changed by this task.
- Tested working state: baseline `43b17d4` plus the existing uncommitted standalone-SQL delivery and these guardrails. No metric or Event calculations changed; all new database objects exist only inside isolated test databases.

## Approval and delivery

The user approved the combined scope and exact message on 2026-12-03: `refactor(stats): deliver standalone SQL and validation safeguards`. Commit and push to `origin` on `stats-sql-integration` are authorized. This checkpoint is included in that delivery commit; verify its commit and remote reference in Git for delivery status.

## Current verification

A fresh `npm run check` passed all 221 tests plus source, generation reproducibility, lint, type, and documentation checks against the combined working tree. Report: `tmp/test-results/2026-12-03_065337_coverage.txt` and its JUnit XML companion. `git diff --check` also passed. Subsequent edits affect only ticket/checkpoint delivery text.

## Next action

Create the approved commit and push `stats-sql-integration` to `origin`, then verify the remote reference matches the local commit. Preserve unrelated architecture-review and GitHub-attribution scratch files and the user's design notes. No implementation work remains for this scope.
