# Remaining game-statistics delivery

Tickets 05–08 add accepted-foul attribution, defensive production, advancement and down efficiency, Drives, and possession time. Ticket 09 integrates the completed result and its delivery checks.

## Reviewable artifacts

- [Metric Reference](../../docs/design/METRIC-REFERENCE.md): Player and Team formulas, shared attribution rules, and intentional Event-model limitations.
- [Metric inventory](../../docs/design/GAME-STATS-INVENTORY.md): every catalog property, explicit unassigned property, nullable unassigned longest, and calculation/test family; generated alongside TypeScript interfaces and parsers, SQL schema/projections, and logical-model JSON examples.
- [Public calculator](../../src/game-stats.ts), [Player SQL](../../database/calculate-player-game-stats.sql), and [Team SQL](../../database/calculate-team-game-stats.sql).
- [Mixed integration tests](../../test/game-stats-integration.test.ts): independently expected values, full roster and Team coverage, additive reconciliation, nonzero passing/receiving reconciliation, deterministic recomputation, JSON/storage round trips, and SQL isolation across Games sharing Player and Play identities.
- Feature tests separately exercise penalties, defense, advancement, and possession using completed records validated by the shared Game fixture boundary. TypeScript and independently authored SQL execute against the same source records.

## Verification scope

The public-seam tests create real in-memory DuckDB databases, insert validated source records, query both SQL summaries, compare TypeScript results and independent expectations, materialize summary rows, round-trip JSON, and run the stored-database audit. SQL never reads those materialized summaries to calculate its results.

The persistent `database/nonstop.duckdb` rebuild is seed-only: 32 Teams, 1,664 Players, and 272 Games. It does not insert the generated completed-Game fixture records or summary examples. Persistent example statistics are not claimed. `db:validate` audits the rebuilt seed database separately.

## Review findings addressed

- Cast new Team-only SQL aggregates to INTEGER at the row boundary.
- Include newly credited defenders in the provisional participation expectations.
- Correct inventory links and link derived offensive totals to the Team projection.
- Derive advancement's TypeScript result shape from the generated Team metric type.
- Confirm final-marker Clock gaps are impossible under the completed-record validator, rather than inventing possession time after the final Play.

The user approved counting penalty first downs only when observable enforcement and down/distance resets establish the award. Ambiguous unchanged first-and-goal automatic awards remain uncredited, as documented in the Metric Reference.

## Final checks

- `npm run check`: 204 tests pass; source, generated-artifact, lint, TypeScript, and documentation checks pass. Coverage output: `tmp/test-results/2026-12-02_200545_coverage.txt`.
- `npm run db:rebuild`: seed counts stated above loaded into the rebuilt persistent schema.
- `npm run db:validate`: stored relationships, Play Types, Drives, and Clock continuity valid.
- Independent reviews found no remaining proven implementation defect after the fixes above.
