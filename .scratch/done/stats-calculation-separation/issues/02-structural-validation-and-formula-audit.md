# 02: Separate structural validation from formula auditing

**What to build:** Validate stored statistics without a calculator and audit formulas with a selected implementation, including real SQL replacement.

**Blocked by:** 01: Make statistics representation independent.

**Status:** resolved

- [x] Validate source records and stored-summary types, identity, relationships, completion, and full roster/Team coverage without importing a concrete statistics calculator. Permit Games without summaries.
- [x] Provide an explicit formula audit over the shared calculation result contract. Select calculation at composition, preserve current synchronous calculateGameStats behavior, and retain comprehensive command corruption detection.
- [x] Prove real SQL calculation can produce, store, structurally validate, and formula-audit results without the current TypeScript metric implementation or changes to representation.
- [x] Prove structurally valid changed metric values pass structural checks and fail formula auditing, while malformed records and incomplete coverage fail structural checks independently.
- [x] Preserve existing comprehensive audit behavior for callers through explicit composition, update documentation, and run focused checks. Resolve this ticket with evidence alongside its implementation.

## Comments

- 2026-12-03: Implemented and verified. Seventeen focused representation, completed-Game, and offensive tests pass. Real SQL produces and stores summaries with all TypeScript calculation modules absent; structural checks accept a valid changed metric while explicit formula auditing rejects it, and incomplete Team coverage fails structural checks. Existing comprehensive corruption tests pass. Full combined verification will follow ticket 03. No commit or push was requested.

- Final combined verification, 2026-12-03: `npm run check` passes all 223 tests and every project check after integration of tickets 01 through 03. Report: `tmp/test-results/2026-12-03_074530_coverage.txt`. Read-only persistent database validation passes; all generated-Game and replacement assertions use real in-memory DuckDB fixtures.
