"""Load Team rows supplied by the validated Team-data entry point."""

import json
import sys
from pathlib import Path

import duckdb


def load(database, teams):
    if not Path(database).is_file():
        raise ValueError('Database file does not exist')
    connection = duckdb.connect(database)
    try:
        connection.execute('BEGIN TRANSACTION')
        inserted = 0
        for team in teams:
            values = [team['team_id'], team['short_name'], team['team_name'], team['region']]
            existing = connection.execute(
                'SELECT team_id, short_name, team_name, region FROM sim_teams '
                'WHERE team_id = ? OR short_name = ? OR LOWER(team_name) = LOWER(?)',
                values[:3],
            ).fetchall()
            if existing:
                if len(existing) == 1 and existing[0] == tuple(values):
                    continue
                raise ValueError(f"Team conflict for {team['team_id']}")
            connection.execute(
                'INSERT INTO sim_teams (team_id, short_name, team_name, region) VALUES (?, ?, ?, ?)',
                values,
            )
            inserted += 1
        connection.execute('COMMIT')
        return inserted
    except Exception:
        connection.execute('ROLLBACK')
        raise
    finally:
        connection.close()


if __name__ == '__main__':
    try:
        count = load(sys.argv[1], json.load(sys.stdin))
        print(f'Loaded {count} Teams')
    except (duckdb.Error, OSError, ValueError, KeyError, IndexError) as error:
        print(f'Could not load Teams: {error}', file=sys.stderr)
        sys.exit(1)
