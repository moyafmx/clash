import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Game, GameId, LeagueId, PlayerInjury } from '../src/football-entities.ts';
import { loadSeasonData } from '../src/game-simulation.ts';
import { fields, firstDownCredits, scoring, sideline, teamFields } from '../src/game-stat-metrics.ts';
import { calculateRankMetrics } from '../src/rank-metrics.ts';
import {
  parsePlayerGameStatsRow,
  parsePlayerInjuryRow,
  parseScheduledGameRow,
  parseTeamGameStatsRow,
} from '../src/rows.ts';
import { buildSeasonExport, type SimulatedGame, seasonExportJson } from '../src/season-export.ts';
import { duckdbImports } from './support/imports.ts';

const LEAGUE = 'A' as LeagueId;
const DATA = loadSeasonData();
const TEAM_IDS = ['BUF', 'CLE', 'MIA', 'NE'];
/** A QB, WR, punter (Position K), and left tackle of each Team, from data/players.json. */
const PLAYER_IDS = new Set(
  ['pl1490', 'pl1325', 'pl2016', 'pl4399']
    .concat(['pl1356', 'pl1025', 'pl1656', 'pl1003'])
    .concat(['pl1051', 'pl1435', 'pl4359', 'pl1001'])
    .concat(['pl1010', 'pl1023', 'pl2032', 'pl1076']),
);

/**
 * Season TEST, four Teams over three Weeks:
 *   Week 1: CLE 21–14 NE; BUF 20–17 MIA in overtime
 *   Week 2: CLE 10–13 BUF; NE and MIA on bye
 *   Week 3: NE 3–0 MIA; CLE 0–7 BUF
 */
const SCHEDULE = [
  {
    id: 'gm0001',
    week: 1,
    home: 'CLE',
    away: 'NE',
    quarters: [
      [7, 7, 0, 7, 0],
      [0, 7, 7, 0, 0],
    ],
  },
  {
    id: 'gm0002',
    week: 1,
    home: 'BUF',
    away: 'MIA',
    quarters: [
      [3, 7, 0, 7, 3],
      [7, 0, 10, 0, 0],
    ],
  },
  {
    id: 'gm0003',
    week: 2,
    home: 'CLE',
    away: 'BUF',
    quarters: [
      [0, 10, 0, 0, 0],
      [3, 3, 7, 0, 0],
    ],
  },
  {
    id: 'gm0004',
    week: 3,
    home: 'NE',
    away: 'MIA',
    quarters: [
      [0, 0, 3, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  },
  {
    id: 'gm0005',
    week: 3,
    home: 'CLE',
    away: 'BUF',
    quarters: [
      [0, 0, 0, 0, 0],
      [0, 7, 0, 0, 0],
    ],
  },
] as const;
type ScheduledScore = (typeof SCHEDULE)[number];

const SEASON = {
  seasonId: DATA.seasonId,
  teams: DATA.teams.filter(team => TEAM_IDS.includes(team.teamId)),
  players: DATA.players.filter(player => PLAYER_IDS.has(player.playerId)),
  scheduledGames: SCHEDULE.map(game =>
    parseScheduledGameRow({
      scheduled_game_id: game.id,
      season_id: DATA.seasonId,
      week: game.week,
      home_team_id: game.home,
      away_team_id: game.away,
    }),
  ),
};

const zeros = (columns: readonly (readonly [string, string, ...unknown[]])[]) =>
  Object.fromEntries(columns.map(([, column]) => [column, 0]));
const identity = (game: ScheduledScore, teamId: string, opponentTeamId: string) => ({
  game_id: game.id,
  league_id: LEAGUE,
  season_id: DATA.seasonId,
  week: game.week,
  team_id: teamId,
  opponent_team_id: opponentTeamId,
});

/** Zeroed Team Game Stats apart from the score by quarter and overtime. */
function teamGameStats(game: ScheduledScore, side: 0 | 1) {
  const [q1, q2, q3, q4, ot] = game.quarters[side];
  return parseTeamGameStatsRow({
    ...zeros([...teamFields, ...scoring]),
    ...identity(game, side ? game.away : game.home, side ? game.home : game.away),
    points: q1 + q2 + q3 + q4 + ot,
    points_q1: q1,
    points_q2: q2,
    points_q3: q3,
    points_q4: q4,
    points_ot: ot,
  });
}

/** Zeroed Player Game Stats with `snaps` and any `columns`. */
function playerGameStats(game: ScheduledScore, playerId: string, snaps: number, columns = {}) {
  const player = DATA.players.find(row => row.playerId === playerId);
  assert.ok(player);
  const opponent = player.teamId === game.home ? game.away : game.home;
  return parsePlayerGameStatsRow({
    ...zeros([...fields, ...firstDownCredits]),
    ...identity(game, player.teamId, opponent),
    player_id: playerId,
    games_played: snaps > 0 ? 1 : 0,
    snaps,
    ...columns,
  });
}

/** Each Game of SCHEDULE with its Team Game Stats, plus any Player Game Stats and Player Injuries given by Game ID. */
function exportedGames(
  extras: Record<string, { players?: SimulatedGame['stats']['players']; injuries?: PlayerInjury[] }> = {},
): SimulatedGame[] {
  return SCHEDULE.map(game => {
    const scheduled = SEASON.scheduledGames.find(row => row.scheduledGameId === game.id);
    assert.ok(scheduled);
    const record: Game = { ...scheduled, gameId: game.id as GameId, leagueId: LEAGUE, periodSeconds: 900 };
    return {
      records: { game: record, injuries: extras[game.id]?.injuries ?? [] },
      stats: { players: extras[game.id]?.players ?? [], teams: [teamGameStats(game, 1), teamGameStats(game, 0)] },
    };
  });
}

const build = (games = exportedGames()) => buildSeasonExport({ leagueId: LEAGUE, seed: 7, data: SEASON, games });

test('the Season Export and its command load without DuckDB', () => {
  assert.deepEqual(duckdbImports('src/season-export.ts'), []);
  assert.deepEqual(duckdbImports('scripts/export-season.ts'), []);
});

test('a Season Export opens with the League, its Teams and Scheduled Games, and its skill Players without Base Ratings', () => {
  const season = build();
  assert.equal(season.league_id, 'A');
  assert.equal(season.season_id, '2026');
  assert.equal(season.seed, 7);
  assert.deepEqual(season.teams[0], {
    team_id: 'NE',
    team_code: 'tm01',
    team_name: 'Patriots',
    region: 'New England',
    conference: 'AFC',
    division: 'EAST',
  });
  assert.deepEqual(season.games[0], {
    game_id: 'gm0001',
    season_id: '2026',
    week: 1,
    home_team_id: 'CLE',
    away_team_id: 'NE',
  });
  // QBs, WRs, and punters (Position K) stay; left tackles don't.
  assert.equal(season.players.length, 12);
  assert.deepEqual(new Set(season.players.map(row => row.position)), new Set(['QB', 'WR', 'K']));
  assert.deepEqual(
    season.players.find(row => row.player_id === 'pl2016'),
    {
      player_id: 'pl2016',
      player_name: DATA.players.find(row => row.playerId === 'pl2016')?.playerName,
      team_id: 'CLE',
      age: DATA.players.find(row => row.playerId === 'pl2016')?.age,
      position: 'K',
      detailed_position: 'P',
      player_unit: 'kicking',
    },
  );
});

test("each Week lists its Games' final score and score by quarter and overtime, by Game ID", () => {
  const season = build();
  assert.deepEqual(
    season.weeks.map(week => week.week),
    [1, 2, 3],
  );
  assert.deepEqual(season.weeks[0].games, [
    {
      game_id: 'gm0001',
      home_team_id: 'CLE',
      home_points: 21,
      home_points_q1: 7,
      home_points_q2: 7,
      home_points_q3: 0,
      home_points_q4: 7,
      home_points_ot: 0,
      away_team_id: 'NE',
      away_points: 14,
      away_points_q1: 0,
      away_points_q2: 7,
      away_points_q3: 7,
      away_points_q4: 0,
      away_points_ot: 0,
    },
    {
      game_id: 'gm0002',
      home_team_id: 'BUF',
      home_points: 20,
      home_points_q1: 3,
      home_points_q2: 7,
      home_points_q3: 0,
      home_points_q4: 7,
      home_points_ot: 3,
      away_team_id: 'MIA',
      away_points: 17,
      away_points_q1: 7,
      away_points_q2: 0,
      away_points_q3: 10,
      away_points_q4: 0,
      away_points_ot: 0,
    },
  ]);
  assert.deepEqual(
    season.weeks.map(week => week.games.map(game => game.game_id)),
    [['gm0001', 'gm0002'], ['gm0003'], ['gm0004', 'gm0005']],
  );
});

test('the Season Export file writes one row per line', () => {
  const text = seasonExportJson({ league_id: 'A', teams: [{ team_id: 'NE' }, { team_id: 'NYJ' }], weeks: [] });
  assert.equal(
    text,
    [
      '{',
      '  "league_id": "A",',
      '  "teams": [',
      '    {"team_id":"NE"},',
      '    {"team_id":"NYJ"}',
      '  ],',
      '  "weeks": []',
      '}',
    ].join('\n'),
  );
  assert.deepEqual(JSON.parse(seasonExportJson(build())), JSON.parse(JSON.stringify(build())));
});

/** A Player Injury from a Play of `game`, out `weeks` Weeks after it. */
function injury(game: ScheduledScore, playerId: string, weeks: number) {
  const player = DATA.players.find(row => row.playerId === playerId);
  assert.ok(player);
  return parsePlayerInjuryRow({
    game_id: game.id,
    league_id: LEAGUE,
    season_id: DATA.seasonId,
    play_id: 40,
    team_id: player.teamId,
    player_id: playerId,
    injury_type: 'Knee',
    injury_week_start: game.week,
    injury_week_end: game.week + weeks,
    total_injury_weeks: weeks,
  });
}

test("each Week lists its skill Players' Player Game Stats with a snap and the Player Injuries in effect", () => {
  const [gm0001, , , gm0004] = SCHEDULE;
  const season = build(
    exportedGames({
      gm0001: {
        // The left tackle is outside the export's Positions; the WR took no snap.
        players: [
          playerGameStats(gm0001, 'pl1490', 62, { pass_yards: 240 }),
          playerGameStats(gm0001, 'pl4399', 62),
          playerGameStats(gm0001, 'pl1325', 0),
          playerGameStats(gm0001, 'pl1356', 58),
        ],
        // NE's QB is out through Week 3; CLE's left tackle is out but not exported.
        injuries: [injury(gm0001, 'pl1356', 2), injury(gm0001, 'pl4399', 1)],
      },
      // NE's QB still plays while injured, and MIA's WR is out past the last Week.
      gm0004: { players: [playerGameStats(gm0004, 'pl1356', 30)], injuries: [injury(gm0004, 'pl1023', 1)] },
    }),
  );
  const ids = (rows: readonly Record<string, unknown>[]) => rows.map(row => row.player_id);
  assert.deepEqual(
    season.weeks.map(({ players }) => [ids(players.player_game_stats), ids(players.player_injuries)]),
    [
      [['pl1356', 'pl1490'], ['pl1356']],
      [[], ['pl1356']],
      [['pl1356'], ['pl1023', 'pl1356']],
    ],
  );
  const [row] = season.weeks[0].players.player_game_stats.filter(stats => stats.player_id === 'pl1490');
  assert.deepEqual(
    [row.game_id, row.team_id, row.opponent_team_id, row.snaps, row.pass_yards],
    ['gm0001', 'CLE', 'NE', 62, 240],
  );
  // The Sideline Stats columns ride in the Player Game Stats rows.
  for (const [, column] of sideline) assert.ok(column in row, column);
  for (const dropped of ['league_id', 'season_id', 'week']) assert.ok(!(dropped in row), dropped);
  // The Player Injury row repeats unchanged in each Week it is in effect.
  const injuryRows = season.weeks.map(({ players }) => players.player_injuries.find(r => r.player_id === 'pl1356'));
  assert.deepEqual(injuryRows[0], injuryRows[2]);
  assert.deepEqual(injuryRows[0], {
    game_id: 'gm0001',
    play_id: 40,
    team_id: 'NE',
    player_id: 'pl1356',
    injury_type: 'Knee',
    injury_week_start: 1,
    injury_week_end: 3,
    total_injury_weeks: 2,
  });
});

test("each Week lists every Team's Rank Metrics, and Team Game Stats for the Teams that played", () => {
  const season = build();
  const teams = (rows: readonly Record<string, unknown>[]) => rows.map(row => row.team_id);
  // NE and MIA are on bye in Week 2: no Team Game Stats, but still ranked.
  assert.deepEqual(
    season.weeks.map(week => teams(week.teams.team_game_stats)),
    [TEAM_IDS, ['BUF', 'CLE'], TEAM_IDS],
  );
  const week2 = season.weeks[1].teams;
  assert.deepEqual(
    week2.team_rank_metrics.map(row => [
      row.team_id,
      row.games_played,
      row.points_total,
      row.games_won,
      row.games_lost,
      row.division_rank,
    ]),
    [
      ['BUF', 2, 33, 2, 0, 1],
      ['CLE', 2, 31, 1, 1, 1],
      ['MIA', 1, 17, 0, 1, 2],
      ['NE', 1, 14, 0, 1, 3],
    ],
  );
  assert.deepEqual(
    week2.team_rank_metrics_allowed.map(row => [row.team_id, row.points_total]),
    [
      ['BUF', 27],
      ['CLE', 27],
      ['MIA', 20],
      ['NE', 21],
    ],
  );
  const [buf] = season.weeks[0].teams.team_game_stats;
  assert.deepEqual([buf.game_id, buf.opponent_team_id, buf.points, buf.points_ot], ['gm0002', 'MIA', 20, 3]);
  // The Rank Metric rows are the calculation's rows for the Week, without the League, Season, and Week.
  const calculated = calculateRankMetrics({
    leagueId: LEAGUE,
    seasonId: SEASON.seasonId,
    teams: SEASON.teams,
    scheduledGames: SEASON.scheduledGames,
    teamGameStats: exportedGames().flatMap(({ stats }) => stats.teams),
  });
  const withoutWeek = ({ league_id, season_id, week, ...row }: Record<string, unknown>) => row;
  assert.deepEqual(
    week2.team_rank_metrics,
    calculated.fact_team_rank_metrics.filter(row => row.week === 2).map(withoutWeek),
  );
  assert.deepEqual(
    week2.team_rank_metrics_allowed,
    calculated.fact_team_rank_metrics_allowed.filter(row => row.week === 2).map(withoutWeek),
  );
  for (const row of [buf, week2.team_rank_metrics[0], week2.team_rank_metrics_allowed[0]])
    for (const dropped of ['league_id', 'season_id', 'week']) assert.ok(!(dropped in row), dropped);
});
