# 01. Seed and simulate a Season in independent Leagues

Status: resolved
Blocked by: None

Implement the approved storage and simulation changes in the parent spec as one coherent change. The Game and Player foreign keys span the affected records, so migrate the storage and its callers together.

- [x] A seed rebuild yields the default 2026 League, the 272 exact Scheduled Games, and no simulated records.
- [x] Games are created or reused in a League and all Game records enforce their context.
- [x] The schema contract and existing callers agree with the new model.

## Comments

2026-12-03 — Implemented Season and League storage, seed rebuilding, Game creation and reuse, and atomic completed-Game saves. Focused DuckDB checks passed for seed parity, referential integrity, retry and rollback, and concurrent schedule loading.
