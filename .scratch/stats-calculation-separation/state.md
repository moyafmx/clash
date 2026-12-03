# Statistics calculation separation checkpoint

Updated: 2026-12-03

## Scope and approved decisions

The user authorized publishing the approved breakdown and implementing tickets 01 through 06. Primary requirement: entirely replace metrics calculation while preserving Player Game Stats and Team Game Stats representation. Calculation, structural validation, and explicit formula auditing seams were confirmed. The parent `spec.md` is unchanged.

## Working state

Branch: `stats-sql-integration`, tracking `origin/stats-sql-integration`. Baseline: `5332677a3e3c622af8033debb92ffbb549051228`. Tickets 01 through 06 and their implementation are uncommitted. No staging, commit, or push occurred. Preserve unrelated scratch directories, operational Git logs, and the user's `docs/design/abbuities.md` notes.

## Progress

- 01 resolved: explicit representation catalog; independent representation generator and readable TypeScript template; calculation policy moved out of representation; named source input and calculation result contracts; baseline compatibility and isolation proofs.
- 02 resolved: calculator-free structural database validation; explicit calculator selection for comprehensive formula auditing at every caller; real SQL replacement demonstrated with TypeScript calculation modules physically absent; structural and formula corruption checks remain distinct.
- 03 resolved: separate calculation generation command; readable authored SQL and SQL projection/aggregation templates; readable inventory template; command and ownership documentation updated. Removed the superseded mixed generator.
- 04 resolved: shared chronology for continuation Fumbles, linked enforcement, effective Clock, and following awards.
- 05 resolved: shared Recorded Event movement facts with separate metric credit rules.
- 06 resolved: consolidated round trips, cross-Game isolation and reachability checks. Verified final separation and recorded TypeScript counts in ticket 06.

## Verification

`npm run check` passed all 219 tests and project checks after ticket 06. Report: `tmp/test-results/2026-12-03_080249_coverage.txt`. `git diff --check` passed.

The isolated check generates and typechecks representation without the current calculation implementation or calculation tooling, performs real SQL/JSON/storage round trips and audits, then restores only calculation tooling and proves stale-output detection and representation immutability under an isolated formula change. Schema, independent schema contract, and public row mapping code are byte-identical to baseline; all ten executable SQL output bodies are unchanged below their generator header. `git diff --check` passes.

Read-only `npm run db:validate` passes against the existing seed database. No persistent rebuild or generated-Game insertion was performed. Replacement and calculation examples run in real in-memory DuckDB databases.

## Pending approvals

No commit message or push is authorized.

## Next action

All six implementation tickets are resolved. The change is available for review.
