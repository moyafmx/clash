# 06: Consolidate verification and prove final separation

**What to build:** Retain all distinct guarantees with less repeated verification and demonstrate the completed separation.

**Blocked by:** 01, 02, 03, 04, 05.

**Status:** resolved

- [x] Consolidate overlapping parity, JSON, storage, and audit setup; remove duplicate two-Game isolation coverage and run reachability checks once per witness with all associated properties asserted.
- [x] Preserve distinct complete-Game filtering, independent example expectations, negative schema checks, no-mutation checks, and comprehensive-audit corruption detection.
- [x] Rerun calculator-unavailable representation and real SQL replacement proofs against final implementation. Preserve all data structures and current metric results.
- [x] Run the complete project check and document representation/calculation ownership, commands, and audited versus structural guarantees.
- [x] Report tracked TypeScript counts against baseline, separating handwritten runtime, generated runtime, tooling, and tests. Preserve unrelated files and resolve this ticket with verification evidence.

## Comments

- 2026-12-03: Consolidated complete-query parity and round trips in the shared test helper. The existing integration test covers both SQL queries across two Games, and each reachability witness now runs one round trip and checks every associated metric. Dedicated filtering, example expectations, schema and no-mutation checks, and audit corruption checks remain covered.
- `npm run check` passed all 219 tests and project checks, including the isolated representation and real SQL replacement proof. Report: `tmp/test-results/2026-12-03_080249_coverage.txt`. Baseline schema, schema contract, row mapping code, and all ten executable SQL bodies match. The database guide documents the generation commands and verification guarantees.

TypeScript physical lines compared with `5332677`. The current count includes new implementation files pending staging. SQL files and template files are excluded. Blank lines, comments, and SQL strings inside TypeScript are included.

| Category | Baseline | Current | Change |
| --- | ---: | ---: | ---: |
| Handwritten runtime | 3,158 | 3,328 | +170 |
| Generated runtime | 1,362 | 1,253 | −109 |
| Tooling | 814 | 873 | +59 |
| Tests and fixtures | 8,778 | 8,828 | +50 |
| Total | 14,112 | 14,282 | +170 |
