import { readFileSync } from 'node:fs';
import { type DuckDBConnection, DuckDBInstance, type DuckDBValue } from '@duckdb/node-api';
import type { Game } from '../../src/football-entities.ts';
import { eventToRow, gameStateToRow, gameToRow, playerToRow, playToRow, scheduledGameToRow } from '../../src/rows.ts';
import type { buildClosingGameFixture } from './game-fixtures.ts';
export async function insertRow(db: DuckDBConnection, table: string, row: Record<string, DuckDBValue>) {
  await db.run(
    `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row)
      .map(() => '?')
      .join(',')})`,
    Object.values(row),
  );
}

export async function insertStoredGame(db: DuckDBConnection, game: Game) {
  await db.run('INSERT INTO dim_seasons VALUES (?) ON CONFLICT DO NOTHING', [game.seasonId]);
  await db.run('INSERT INTO dim_leagues VALUES (?, ?) ON CONFLICT DO NOTHING', [game.leagueId, game.seasonId]);
  const schedule = scheduledGameToRow(game);
  await db.run(
    'INSERT INTO dim_scheduled_games VALUES (?, ?, ?, ?, ?) ON CONFLICT (season_id, scheduled_game_id) DO NOTHING',
    [schedule.scheduled_game_id, schedule.season_id, schedule.week, schedule.home_team_id, schedule.away_team_id],
  );
  await insertRow(db, 'dim_games', { ...gameToRow(game) });
}

export async function withStoredGame(
  fixture: ReturnType<typeof buildClosingGameFixture>,
  run: (db: DuckDBConnection) => Promise<void>,
) {
  const instance = await DuckDBInstance.create(':memory:');
  const db = await instance.connect();
  try {
    await db.run(readFileSync('sql/schema.sql', 'utf8'));
    await db.run(
      "INSERT INTO dim_teams VALUES ('CLE','tm01','Browns','Cleveland'),('NE','tm02','Patriots','New England')",
    );
    await insertStoredGame(db, fixture.game);
    for (const p of fixture.players) await insertRow(db, 'dim_players', { ...playerToRow(p) });
    for (const p of fixture.plays) await insertRow(db, 'fact_plays', { ...playToRow(p) });
    for (const e of fixture.events) await insertRow(db, 'fact_events', { ...eventToRow(e) });
    for (const s of fixture.states) await insertRow(db, 'fact_game_states', { ...gameStateToRow(s) });
    await run(db);
  } finally {
    db.closeSync();
    instance.closeSync();
  }
}
