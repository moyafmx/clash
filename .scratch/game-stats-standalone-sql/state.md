# Standalone statistics SQL checkpoint

Updated: 2026-12-03

## Scope and approved decisions

The user selected both complete standalone Player/Team SQL calculations and smaller executable family examples. Preserve the two statistics fact tables and all metric results; remove all 11 helper views. The three approved tickets are under this feature's `issues/` directory. Examples and generated outputs belong in the repository.

## Working state

- Branch: `stats-sql-integration`; baseline `43b17d461990af491310a972087f2083c99311b0`.
- Implementation is uncommitted in the integration workspace. All three isolated implementation worktrees were integrated, byte-verified, and removed.
- The subsequent agent-guardrails work shares this workspace; its checkpoint is `../agent-guardrails/state.md`. Read it for the latest combined verification and pending approvals.

## Progress

All three SQL tickets are implementation-complete and reviewed. Both complete SELECTs and eight examples are available; `database/README.md` explains direct execution and regeneration. No helper database objects are installed.

## Verification

The SQL working state passed 212 tests plus source/generation/lint/type/docs checks, with zero Standards or Spec review findings. A source-only replay matched TypeScript for 162 constructed fixtures: 2,592 Player and 324 Team rows, zero views. The persistent rebuild was seed-only (32 Teams, 1,664 Players, 272 Games) and validated. These results precede the agent-guardrails edits; consult that feature's checkpoint for current combined evidence.

## Approval and delivery

The user approved the combined scope and exact message on 2026-12-03: `refactor(stats): deliver standalone SQL and validation safeguards`. Commit and push to `origin` on `stats-sql-integration` are authorized. This checkpoint is included in that delivery commit; verify its commit and remote reference in Git for delivery status.

## Current verification

`npm run check` passed against the combined working tree on 2026-12-03: all 221 tests plus source, generation, lint, type, and documentation checks. Report: `tmp/test-results/2026-12-03_065337_coverage.txt` and its JUnit XML companion. `git diff --check` passed. No calculation inputs changed after this run; only delivery/checkpoint text was updated. No persistent database rebuild was repeated because the schema is unchanged since the recorded validated rebuild.

## Next action

Create the approved commit and push `stats-sql-integration` to `origin`, then verify the remote reference matches the local commit. Preserve unrelated architecture-review and GitHub-attribution scratch files and the user's design notes. No implementation work remains for this scope.
