import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ratingKeys } from '../src/football-entities.ts';
import { gameToRow, parseGameRow, parsePlayerRow, parseTeamRow, playerToRow, teamToRow } from '../src/rows.ts';

test('maps team and game rows both ways and rejects bad values', () => {
  const team = {
    team_id: 'CLE',
    team_code: 'tm01',
    team_name: 'Browns',
    region: 'Cleveland',
    conference: 'AFC',
    division: 'NORTH',
  };
  const game = {
    game_id: 'gm0001',
    league_id: 'DEFAULT',
    scheduled_game_id: 'gm0001',
    season_id: '2026',
    week: 1,
    home_team_id: 'CLE',
    away_team_id: 'NE',
    period_seconds: 900,
  };
  assert.deepEqual(teamToRow(parseTeamRow(team)), team);
  assert.deepEqual(teamToRow(parseTeamRow({ ...team, team_name: ' Browns ', region: ' Cleveland ' })), team);
  assert.deepEqual(gameToRow(parseGameRow(game)), game);
  assert.throws(() => parseTeamRow({ ...team, team_id: 1 }));
  assert.throws(() => parseTeamRow({ ...team, team_id: 'tm01', team_code: 'CLE' }));
  assert.throws(() => parseTeamRow({ ...team, team_code: undefined, short_name: 'CLE' }));
  assert.throws(() => parseTeamRow({ ...team, team_name: '\t' }));
  assert.throws(() => parseGameRow({ ...game, away_team_id: 'CLE' }));
  assert.throws(() => parseGameRow({ ...game, game_id: undefined, sim_game_id: 'gm0001' }));
  assert.throws(() => parseGameRow({ ...game, season_id: undefined, season: '2026' }));
  assert.throws(() => parseGameRow({ ...game, week: '1' }));
  assert.throws(() => parseGameRow({ ...game, period_seconds: undefined }), /Invalid Game/);
});

test('maps every player rating and rejects missing or invalid row values', () => {
  const ratings = Object.fromEntries(ratingKeys.map((key, i) => [key, i]));
  const row = {
    player_id: 'pl1000',
    season_id: '2026',
    player_name: 'Example',
    team_id: 'CLE',
    age: 25,
    position: 'OL',
    detailed_position: 'LS',
    player_unit: 'kicking',
    ...ratings,
  };
  assert.deepEqual(playerToRow(parsePlayerRow(row)), row);
  assert.throws(() => parsePlayerRow({ ...row, age: '25' }));
  const withoutHeight: Record<string, unknown> = { ...row };
  delete withoutHeight.hgt;
  assert.throws(() => parsePlayerRow(withoutHeight));
});

test('rejects input that is not a row at all', () => {
  for (const notARow of [null, undefined, [], 'CLE', 42]) {
    assert.throws(() => parseTeamRow(notARow), /Invalid row/);
    assert.throws(() => parseGameRow(notARow), /Invalid row/);
    assert.throws(() => parsePlayerRow(notARow), /Invalid row/);
  }
});

test('a stored Game row requires a League and Scheduled Game', () => {
  const game = {
    game_id: 'gm0001',
    season_id: '2026',
    week: 1,
    home_team_id: 'CLE',
    away_team_id: 'NE',
    period_seconds: 900,
  };
  assert.throws(() => parseGameRow(game), /Invalid Game/);
  const scheduled = { ...game, league_id: 'DEFAULT', scheduled_game_id: 'gm0002' };
  assert.deepEqual(gameToRow(parseGameRow(scheduled)), scheduled);
});
