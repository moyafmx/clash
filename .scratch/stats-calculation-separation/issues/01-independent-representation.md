# 01: Make statistics representation independent

**What to build:** Use and generate Player Game Stats and Team Game Stats without loading the metrics calculator, while preserving existing data.

**Blocked by:** None (can start immediately).

**Status:** resolved

- [x] Preserve the complete baseline field sets, domain types, SQL columns, JSON names, keys, nullability, ranges, and public model/row imports. Change no stored schema or metric meaning.
- [x] Separate representation metadata, generation, parsers, and mappings from calculation helpers and policy. Define shared completed-Game calculation input and result contracts independently of concrete functions.
- [x] Provide independently runnable representation generation without calculation code, SQL composition, or witness registries. Keep explicit unassigned storage metadata and independently verify its reachability evidence.
- [x] Prove representation imports, typechecking, artifact reproducibility, baseline-row parsing, and JSON/storage round trips in isolation with calculation modules unavailable. Preserve current calculator results.
- [x] Update ownership documentation and run focused checks. Resolve this ticket with evidence alongside its implementation.

## Comments

- 2026-12-03: Implemented and verified. Five representation and mixed-Game integration tests pass; independent baseline field/mapping/range assertions and calculator-unavailable generation/import/typechecking pass. Real SQL storage proof also passes in the isolated environment. Stored schema is byte-identical to baseline. Full combined verification will follow ticket 03. No commit or push was requested.

- Final combined verification, 2026-12-03: `npm run check` passes all 223 tests and every project check after integration of tickets 01 through 03. Report: `tmp/test-results/2026-12-03_074530_coverage.txt`. Read-only persistent database validation passes; all generated-Game and replacement assertions use real in-memory DuckDB fixtures.
