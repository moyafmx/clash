"""Rebuild database/nonstop.duckdb from database/schema.sql and the seed files in data/.

Usage: npm run db:rebuild   (needs the duckdb Python package; see test/requirements.txt)

The database is built in a temporary file and only replaces the existing one if every
row loads, so a failed rebuild leaves the old database untouched. Close any open DuckDB
session on the file first.
"""
import os
from pathlib import Path

import duckdb

DATABASE = Path("database/nonstop.duckdb")
SCHEMA = Path("database/schema.sql")
# Load order respects foreign keys: Teams before anything that references them.
SEEDS = [("dim_teams", Path("data/teams.json")), ("dim_players", Path("data/players.json"))]


def main() -> None:
    temp = DATABASE.with_suffix(".rebuild.duckdb")
    temp.unlink(missing_ok=True)
    with duckdb.connect(str(temp)) as db:
        db.execute(SCHEMA.read_text())
        for table, seed in SEEDS:
            columns = [row[0] for row in db.execute(
                "SELECT column_name FROM information_schema.columns WHERE table_name = ? ORDER BY ordinal_position",
                [table],
            ).fetchall()]
            db.execute(f"INSERT INTO {table} SELECT {', '.join(columns)} FROM read_json_auto(?)", [str(seed)])
            count = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
            print(f"{table}: {count} rows from {seed}")
    Path(str(DATABASE) + ".wal").unlink(missing_ok=True)
    os.replace(temp, DATABASE)
    print(f"rebuilt {DATABASE}")


if __name__ == "__main__":
    main()
