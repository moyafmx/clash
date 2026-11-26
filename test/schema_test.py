import sys
import unittest
from pathlib import Path

import duckdb


RATINGS = "hgt stre spd endu thv thp tha bsc elu rtr hnd rbk pbk pcv tck prs rns kpw kac ppw pac".split()
COLUMNS = ["player_id", "player_name", "team_id", "age", "position", "detailed_position", "player_unit", "injury_status", *RATINGS]
INSERT_PLAYER = f"INSERT INTO players ({', '.join(COLUMNS)}) VALUES ({', '.join('?' for _ in COLUMNS)})"
SCHEMA = Path(sys.argv.pop()) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "database" / "schema.sql"


class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = duckdb.connect(":memory:")
        self.db.execute(SCHEMA.read_text())
        self.db.execute("INSERT INTO sim_teams VALUES ('tm01', 'CLE', 'Browns', 'Cleveland'), ('tm02', 'NE', 'Patriots', 'New England')")
        self.player = ["pl1000", "Example Player", "tm01", 25, "OL", "LS", "kicking", "healthy", *([50] * len(RATINGS))]

    def tearDown(self):
        self.db.close()

    def rejects(self, sql, values=()):
        with self.assertRaises(duckdb.ConstraintException):
            self.db.execute(sql, values)

    def test_valid_rows_and_identity(self):
        self.db.execute("UPDATE sim_teams SET short_name = 'KC' WHERE team_id = 'tm01'")
        self.assertEqual(self.db.execute("SELECT team_id FROM sim_teams WHERE short_name = 'KC'").fetchone()[0], "tm01")
        self.db.execute(INSERT_PLAYER, self.player)
        self.db.execute(INSERT_PLAYER, ["pl1001", *self.player[1:]])
        self.db.execute("UPDATE players SET team_id = 'tm02' WHERE player_id = 'pl1000'")
        self.assertEqual(self.db.execute("SELECT player_id FROM players WHERE team_id = 'tm02'").fetchone()[0], "pl1000")
        self.db.execute("INSERT INTO sim_games VALUES ('sg0001', 'tm01', 'tm02')")
        self.assertEqual(self.db.execute("SELECT count(*) FROM sim_teams").fetchone()[0], 2)

    def test_team_and_game_constraints(self):
        for values in [("tm01", "NY"), ("tm03", "CLE"), ("tm00", "NY"), ("tm33", "NY"), ("tm03", "N"), ("tm03", "ny"), ("tm03", "NYYY")]:
            with self.subTest(values=values):
                self.rejects("INSERT INTO sim_teams (team_id, short_name, team_name, region) VALUES (?, ?, 'Giants', 'New York')", values)
        self.db.execute("INSERT INTO sim_games VALUES ('sg0001', 'tm01', 'tm02')")
        for values in [("sg0001", "tm01", "tm02"), ("sg0000", "tm01", "tm02"), ("sg0002", "tm01", "tm01"), ("sg0002", "tm01", "tm03")]:
            with self.subTest(values=values):
                self.rejects("INSERT INTO sim_games VALUES (?, ?, ?)", values)
        self.rejects("DELETE FROM sim_teams WHERE team_id = 'tm01'")
        self.rejects("UPDATE sim_teams SET team_id = 'tm03' WHERE team_id = 'tm01'")

    def test_team_names_are_trimmed_nonblank_and_unique_ignoring_case(self):
        self.db.execute("INSERT INTO sim_teams VALUES ('tm03', 'NYJ', 'Jets', 'New York')")
        self.db.execute("INSERT INTO sim_teams VALUES ('tm04', 'NYG', 'Giants', 'New York')")
        for values in [('tm05', 'KC', 'bRoWnS', 'Kansas City'), ('tm05', 'KC', '', 'Kansas City'),
                       ('tm05', 'KC', ' Chiefs', 'Kansas City'), ('tm05', 'KC', 'Chiefs', '  '),
                       ('tm05', 'KC', 'Chiefs', '\tKansas City'), ('tm05', 'KC', '\u00a0Chiefs', 'Kansas City'),
                       ('tm05', 'KC', 'Chiefs', 'Kansas City\u2029')]:
            with self.subTest(values=values):
                self.rejects("INSERT INTO sim_teams VALUES (?, ?, ?, ?)", values)

    def test_player_values(self):
        for index, invalid in [(0, "pl0999"), (0, "pl10000"), (1, ""), (1, "   "), (1, " \t\n"), (1, "\u00a0"), (1, "\u2003\u3000"), (1, "A" * 61), (2, "tm03"), (3, -1), (6, "offense"), (7, "unknown")]:
            values = self.player.copy()
            values[index] = invalid
            with self.subTest(index=index, invalid=invalid):
                self.rejects(INSERT_PLAYER, values)
        for index, rating in enumerate(RATINGS, start=8):
            for value in (-1, 101, None):
                values = self.player.copy()
                values[index] = value
                with self.subTest(rating=rating, value=value):
                    self.rejects(INSERT_PLAYER, values)
        self.db.execute(INSERT_PLAYER, [*self.player[:1], "A" * 60, *self.player[2:]])
        self.rejects(INSERT_PLAYER, self.player)

    def test_all_position_combinations(self):
        positions = [(p, p, "offense") for p in ("QB", "RB", "WR", "TE")]
        positions += [("OL", p, "offense") for p in ("LT", "LG", "C", "RG", "RT")]
        positions += [("OL", "LS", "kicking")]
        positions += [("DL", p, "defense") for p in ("DE", "DT", "NT")]
        positions += [("DP", p, "defense") for p in ("LB", "CB", "FS", "SS")]
        positions += [("K", p, "kicking") for p in ("K", "P")]
        for i, (position, detail, unit) in enumerate(positions):
            values = self.player.copy()
            values[0] = f"pl{1000+i}"
            values[4:7] = [position, detail, unit]
            with self.subTest(position=position, detail=detail, unit=unit):
                self.db.execute(INSERT_PLAYER, values)


if __name__ == "__main__":
    unittest.main()
