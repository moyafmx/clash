import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PGlite } = require('@electric-sql/pglite');

test('PostgreSQL enforces identity, references, positions and every rating', async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
    await db.query("INSERT INTO sim_teams VALUES ('tm01', 'CLE'), ('tm02', 'NE')");
    await assert.rejects(db.query("INSERT INTO sim_teams VALUES ('tm01', 'NY')"));
    await assert.rejects(db.query("INSERT INTO sim_teams VALUES ('tm03', 'CLE')"));
    await assert.rejects(db.query("INSERT INTO sim_teams VALUES ('tm33', 'NY')"));
    await db.query("INSERT INTO sim_games VALUES ('sg0001', 'tm01', 'tm02')");
    await assert.rejects(db.query("INSERT INTO sim_games VALUES ('sg0002', 'tm01', 'tm01')"));
    await assert.rejects(db.query("INSERT INTO sim_games VALUES ('sg0003', 'tm01', 'tm03')"));
    const keys = 'hgt stre spd endu thv thp tha bsc elu rtr hnd rbk pbk pcv tck prs rns kpw kac ppw pac'.split(' ');
    const columns = ['player_id', 'name', 'team_id', 'age', 'position', 'detailed_position', 'player_unit', 'injury_status', ...keys];
    const values = ['pl1000', 'Example', 'tm01', 25, 'OL', 'LS', 'kicking', 'healthy', ...keys.map(() => 50)];
    const insert = `INSERT INTO players (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`;
    await db.query(insert, values);
    await db.query(insert, ['pl1001', ...values.slice(1)]);
    await db.query("UPDATE sim_teams SET short_name = 'KC' WHERE team_id = 'tm01'");
    assert.equal((await db.query("SELECT team_id FROM sim_teams WHERE short_name = 'KC'")).rows[0].team_id, 'tm01');
    await db.query("UPDATE players SET team_id = 'tm02' WHERE player_id = 'pl1000'");
    assert.equal((await db.query("SELECT player_id FROM players WHERE team_id = 'tm02'")).rows[0].player_id, 'pl1000');
    await assert.rejects(db.query(insert, ['pl1002', ...values.slice(1, 6), 'offense', ...values.slice(7)]));
    await assert.rejects(db.query(insert, ['pl1002', '   ', ...values.slice(2)]));
    await assert.rejects(db.query(insert, ['pl1002', values[1], 'tm03', ...values.slice(3)]));
    await assert.rejects(db.query(insert, ['pl1002', ...values.slice(1, 3), -1, ...values.slice(4)]));
    await assert.rejects(db.query(insert, ['pl1002', ...values.slice(1, 7), 'unknown', ...values.slice(8)]));
    for (let i = 0; i < keys.length; i++) {
      const invalid = [...values];
      invalid[0] = 'pl1002';
      invalid[8 + i] = 101;
      await assert.rejects(db.query(insert, invalid), `invalid ${keys[i]}`);
    }
    await assert.rejects(db.query("DELETE FROM sim_teams WHERE team_id = 'tm01'"));
    await assert.rejects(db.query("UPDATE sim_teams SET team_id = 'tm03' WHERE team_id = 'tm01'"));
  } finally {
    await db.close();
  }
});
