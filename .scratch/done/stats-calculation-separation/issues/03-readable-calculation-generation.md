# 03: Make calculation artifact generation readable

**What to build:** Inspect and regenerate calculation artifacts from readable authored sources while representation remains unchanged.

**Blocked by:** 01: Make statistics representation independent.

**Status:** resolved

- [x] Replace giant escaped source strings with readable source/templates and place substantial authored SQL, including aggregation and projections, in SQL sources. Avoid adding a framework.
- [x] Use accurately named independently runnable representation and calculation generation commands, and update all callers and documentation. Remove superseded mixed-purpose generation.
- [x] Preserve independent TypeScript and SQL calculations, two complete executable SELECTs, eight runnable examples, and no installed calculation objects. Keep shared formulas authoritative.
- [x] Verify separate reproducibility checks, stale-output rejection, unchanged stored representation, and executable outputs in real DuckDB. A calculation-only change must not alter representation artifacts.
- [x] Run applicable checks and the full project check after tickets 01 through 03 are integrated. Resolve this ticket with evidence alongside its implementation.

## Comments

- 2026-12-03: Implemented readable representation and inventory templates, authored credit SQL, and SQL templates for aggregation and Player/Team projections. Removed the mixed generation command and updated commands, callers, and documentation. All ten executable query/example bodies are byte-identical to their baseline bodies below the updated generator header. Schema, independent schema contract, and public row mapping code are byte-identical to baseline.
- Verification: `npm run check` passes all 223 tests plus source, separate generation reproducibility, lint, TypeScript, and documentation checks. Report: `tmp/test-results/2026-12-03_074530_coverage.txt` and its JUnit XML companion. The calculator-unavailable isolation test also rejects stale calculation outputs and proves an isolated formula change leaves representation outputs unchanged. Read-only `npm run db:validate` passes against the existing seed database. No schema rebuild or persistent example insertion occurred. `git diff --check` passes. No commit or push was requested.
