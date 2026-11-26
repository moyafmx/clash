"""Migrate the initial, empty Clash schema to the Team property model."""

import sys
from pathlib import Path

import duckdb


def schema_fingerprint(connection):
    tables = connection.execute("SELECT table_name, sql FROM duckdb_tables() WHERE schema_name = 'main' AND table_name IN ('sim_teams', 'sim_games', 'players') ORDER BY table_name").fetchall()
    indexes = connection.execute("SELECT index_name, sql FROM duckdb_indexes() WHERE schema_name = 'main' AND table_name IN ('sim_teams', 'sim_games', 'players') ORDER BY index_name").fetchall()
    return tables, indexes


def expected_schema(filename: str):
    connection = duckdb.connect(':memory:')
    try:
        connection.execute(Path(__file__).with_name(filename).read_text())
        return schema_fingerprint(connection)
    finally:
        connection.close()


def migrate(database: str) -> None:
    if not Path(database).is_file():
        raise RuntimeError('Database file does not exist; no changes made')
    connection = duckdb.connect(database)
    try:
        connection.execute('BEGIN TRANSACTION')
        tables = {row[0] for row in connection.execute('SHOW TABLES').fetchall()}
        if not {'sim_teams', 'sim_games', 'players'} <= tables:
            raise RuntimeError('Expected the initial Clash schema; no changes made')
        existing_schema = schema_fingerprint(connection)
        if existing_schema == expected_schema('schema.sql'):
            connection.execute('COMMIT')
            return
        if existing_schema != expected_schema('legacy-schema.sql'):
            raise RuntimeError('Unexpected Clash schema; no changes made')
        if any(connection.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] for table in ('sim_games', 'players', 'sim_teams')):
            raise RuntimeError('Existing data requires Team names and regions; no changes made')
        for table in ('sim_games', 'players', 'sim_teams'):
            connection.execute(f'DROP TABLE {table}')
        connection.execute(Path(__file__).with_name('schema.sql').read_text())
        connection.execute('COMMIT')
    except Exception:
        connection.execute('ROLLBACK')
        raise
    finally:
        connection.close()


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 database/migrate_team_properties.py PATH_TO_DATABASE')
    migrate(sys.argv[1])
