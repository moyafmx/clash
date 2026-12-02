# Event and Play storage contracts

Status: resolved
Blocked by: none

## Scope

Implement the spec Event fields, foul catalogue, new Play Types, row parsers, SQL constraints, and persistent storage validation. Test strict round-trips and invalid rows at public parser/storage boundaries. Preserve existing uncommitted changes. Coordinate src/model.ts parser edits with behavior validator edits.

Spec: [../spec.md](../spec.md).

## Completion

Record changes and concrete verification under Comments; resolve in the same eventual commit as implementation.

## Comments

- 2026/12/01: Implemented required Event Details/recording fields, strict foul/enforcement qualifiers and Player cardinality, 11 Play Types, flat row mapping, SQL metadata checks, and narrow copied-state relationship audit. Public parser/row and in-memory DuckDB slices went RED then GREEN. `node --test test/penalty-fields.test.ts` passes 7 tests; the wider storage/parser selection passes pending behavior integration for the interception fixture. `npm run check:sources` and focused Biome checks pass. `npm run db:rebuild` loaded 32 Teams, 1664 Players, and 272 Games into this isolated worktree database; no generated Plays, Events, or Game States were inserted by that rebuild. Integration validation and ticket resolution remain pending.

- Merger: applied only model/storage-owned deltas against the preserved workspace baseline; borrowed test/support changes were not copied.

- 2026/12/02: Complete and integrated. Final `npm run check` passes all 127 tests, source checks, formatting, typecheck, and 19 documented JSON examples. Real DuckDB storage verifies 148 branch examples plus worked penalty and split-turnover cases. Both Standards and Spec reviewers confirmed review findings resolved.
