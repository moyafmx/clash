# 01: Tidy the SQL folder

**What to build:** `sql/` holds only tracked files, grouped by role: schema, README, and contract at the top; validation queries in `validation/`; statistics SQL in `stats/`, with hand-written components in `stats/credits/`, templates in `stats/templates/`, and the generated complete queries and `examples/` beside them. Uncommitted local data moves to a gitignored `local-only/` folder: the DuckDB database, its rebuild backup, and `2026-nfl-simplified-league.json`. The stale JSON row exports are deleted.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `sql/` contains no untracked files; `.gitignore` ignores `local-only/` instead of `sql/*.json`.
- [x] Scripts, tests, generators, and docs use the new paths; `npm run stats:generate:calculations` writes to `sql/stats/`.
- [x] `npm run db:rebuild` backs up to `local-only/nonstop.backup.duckdb`; the 272 games load into `local-only/nonstop.duckdb`.
- [x] `npm run check` and `npm run db:validate` pass.

## Comments

- 2026-12-03: Implemented. `sql/` now holds only tracked files (32 → 26 entries after removing the 5 stale JSON exports and moving the database, backup, and league JSON to `local-only/`). `.gitignore` replaces `*.duckdb`, `*.duckdb.wal`, and `sql/*.json` with `local-only/`; `db:rebuild` creates the folder if missing. Generators, scripts, tests, docs, and the database README (new Layout section) use the new paths, and every Markdown link resolves. Verified: `npm run check` passes (221 tests); `db:rebuild` backed up to `local-only/nonstop.backup.duckdb`; the 272 games reloaded into `local-only/nonstop.duckdb`; `npm run db:validate` passes.
- 2026-12-03: Renamed `database/` to `sql/`, since it no longer holds the database. Paths updated across scripts, tests, docs, and the `tmp/` loader; `npm run check` (221 tests) and `npm run db:validate` pass.
