# Penalty and turnover record validation

Status: resolved
Blocked by: 01

## Scope

Implement historical versus effective Event interpretation, penalty outcomes and cancellation across splits, turnover classifications and continuation boundaries, participant summaries, Yard Gain, copied states, Drive grouping, and conversion exceptions. Use checkGameRecords/checkEvents and storage as the agreed test seams. Migrate existing fixture expectations to the new model.

Spec: [../spec.md](../spec.md).

## Completion

Record changes and concrete verification under Comments; resolve in the same eventual commit as implementation.

## Comments

- 2026/12/02: Integrated behavior worker deltas into the primary worktree, preserving the model/storage contract and workspace baseline. The worker passed 52 targeted tests before integration. Final review found an independent-penalty fouler inheritance regression; fixes and final full-suite verification are in progress.

- 2026/12/02: Complete and integrated. Final `npm run check` passes all 127 tests, source checks, formatting, typecheck, and 19 documented JSON examples. Real DuckDB storage verifies 148 branch examples plus worked penalty and split-turnover cases. Both Standards and Spec reviewers confirmed review findings resolved.
