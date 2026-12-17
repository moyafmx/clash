# The Season Export runs without the database, so Rank Metrics also have a TypeScript calculation

A Season Export simulates a League in memory and writes one file, with no DuckDB involved: no database file, and no in-memory DuckDB either. Rank Metrics, Team Records, Division Ranks, and Conference Ranks used to exist only as SQL generated from `RANK_METRICS`, so the export needs a TypeScript calculation of them. The SQL stays the calculation the database stores. The DuckDB tests require the two to match exactly, following the same pattern as Game Stats, whose TypeScript calculator the SQL is checked against.

## Considered Options

- **Read the League from `local-only/nonstop.duckdb` after `sim:season`**: rejected. The export would depend on a database that is local-only and gets rebuilt.
- **Run the existing SQL in an in-memory DuckDB**: rejected. It reuses the SQL, but the export would still depend on the DuckDB library.

## Consequences

- Any change to a Rank Metric, a rank's tie-break, or a bye Week's handling must change both calculations, and the DuckDB tier catches any drift between them.
- The export validates each Game with the TypeScript record checks before it calculates anything, because no database load runs those checks first.
