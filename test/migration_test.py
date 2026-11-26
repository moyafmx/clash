import importlib.util
import tempfile
import unittest
from pathlib import Path

import duckdb

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('migration', root / 'database' / 'migrate_team_properties.py')
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.path = str(Path(self.directory.name) / 'test.duckdb')
        db = duckdb.connect(self.path)
        db.execute((root / 'database' / 'legacy-schema.sql').read_text())
        db.close()

    def tearDown(self):
        self.directory.cleanup()

    def test_empty_database_migrates_and_can_be_reapplied(self):
        migration.migrate(self.path)
        migration.migrate(self.path)
        db = duckdb.connect(self.path, read_only=True)
        columns = {row[1] for row in db.execute("PRAGMA table_info('sim_teams')").fetchall()}
        player_columns = {row[1] for row in db.execute("PRAGMA table_info('players')").fetchall()}
        self.assertEqual(columns, {'team_id', 'short_name', 'team_name', 'region'})
        self.assertIn('player_name', player_columns)
        self.assertNotIn('name', player_columns)
        db.close()

    def test_existing_data_is_preserved(self):
        db = duckdb.connect(self.path)
        db.execute("INSERT INTO sim_teams VALUES ('tm01', 'KC')")
        db.close()
        with self.assertRaisesRegex(RuntimeError, 'Existing data'):
            migration.migrate(self.path)
        db = duckdb.connect(self.path, read_only=True)
        self.assertEqual(db.execute('SELECT * FROM sim_teams').fetchall(), [('tm01', 'KC')])
        db.close()

    def test_extra_column_is_preserved(self):
        db = duckdb.connect(self.path)
        db.execute('ALTER TABLE players ADD COLUMN player_note VARCHAR')
        db.close()
        with self.assertRaisesRegex(RuntimeError, 'Unexpected Clash schema'):
            migration.migrate(self.path)
        db = duckdb.connect(self.path, read_only=True)
        self.assertIn('player_note', {row[1] for row in db.execute("PRAGMA table_info('players')").fetchall()})
        db.close()

    def test_partial_migration_is_not_treated_as_complete(self):
        db = duckdb.connect(self.path)
        db.execute('ALTER TABLE sim_teams ADD COLUMN team_name VARCHAR')
        db.execute('ALTER TABLE sim_teams ADD COLUMN region VARCHAR')
        db.execute('ALTER TABLE players RENAME COLUMN name TO player_name')
        db.close()
        with self.assertRaisesRegex(RuntimeError, 'Unexpected Clash schema'):
            migration.migrate(self.path)

    def test_missing_database_is_not_created(self):
        path = Path(self.directory.name) / 'missing.duckdb'
        with self.assertRaisesRegex(RuntimeError, 'does not exist'):
            migration.migrate(str(path))
        self.assertFalse(path.exists())


if __name__ == '__main__':
    unittest.main()
