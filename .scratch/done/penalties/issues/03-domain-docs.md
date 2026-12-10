# Coordinated model documentation

Status: resolved
Blocked by: none

## Scope

Update GLOSSARY.md, conceptual/logical models, PLAY-TYPES.md, JSON examples, document versions/revision histories and a durable ADR where justified. Remove contradictory old rules. Do not implement generation or Rulebook algorithms. Contract is approved in spec; verify examples after behavior integration.

Spec: [../spec.md](../spec.md).

## Completion

Record changes and concrete verification under Comments; resolve in the same eventual commit as implementation.

## Comments

- 2026/12/01: Updated glossary, conceptual/logical models, Play Type catalogue and ADRs for the agreed penalty/turnover contract. Existing marked Event JSON examples now include required metadata. Final parser/example validation awaits integration of tickets 01 and 02.

- Local checks: document versions match top revision rows; all 25 documented Event JSON rows include event_details and is_recorded. `npm run check:docs` currently stops only at the bound kickoff fixture because this isolated docs worktree still has the pre-ticket-01 row mapper/fixture. Re-run after integrating model/storage and behavior patches. No implementation files changed by this ticket.

- Merger: applied documentation-only deltas against the preserved workspace baseline; final integrated checks pending.

- 2026/12/02: Complete and integrated. Final `npm run check` passes all 127 tests, source checks, formatting, typecheck, and 19 documented JSON examples. Real DuckDB storage verifies 148 branch examples plus worked penalty and split-turnover cases. Both Standards and Spec reviewers confirmed review findings resolved.
