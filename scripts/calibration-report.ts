// Compare one simulated Season's totals with the 272 translated legacy Games, or with another simulated Season.
// Team metrics are league Season totals; Player metrics are each offensive Player's Season totals against his own.
// A value passes within 30%. A position's metric passes when at least 80% of its judged Players pass; a Player is
// judged on a metric only when his baseline total reaches the metric's volume floor.
// Usage: npm run sim:calibrate -- [--seed N] [--baseline-seed M]
import { parseArgs } from 'node:util';
import type { GameState, LeagueId, Player } from '../src/football-entities.ts';
import { gameFileRecords, listGameFiles, readGameFile } from '../src/game-files.ts';
import type { GameRecords, GameStatsResult } from '../src/game-records.ts';
import { loadSeasonData, simulateGame } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { TRANSLATED_GAMES } from './translated-games.ts';

const GATE = 0.3;
const PLAYER_SHARE = 0.8;
const MIN_JUDGED = 5;

type PlayerStats = GameStatsResult['players'][number];
type TeamStats = GameStatsResult['teams'][number];
interface Season {
  label: string;
  games: { records: GameRecords; stats: GameStatsResult }[];
}

const fgBands = ['0To19', '20To29', '30To39', '40To49', '50Plus'] as const;
const fgAttempts = (s: PlayerStats | TeamStats) => fgBands.reduce((sum, band) => sum + s[`fgAttempts${band}`], 0);
const fgMade = (s: PlayerStats | TeamStats) => fgBands.reduce((sum, band) => sum + s[`fgMade${band}`], 0);

const teamMetrics: Record<string, (season: Season) => number> = {
  points: season => sumTeams(season, team => team.points),
  scrimmagePlays: season => sumTeams(season, team => team.passAttempts + team.rushAttempts + team.sacked),
  passAttempts: season => sumTeams(season, team => team.passAttempts),
  passCompletions: season => sumTeams(season, team => team.passCompletions),
  passYards: season => sumTeams(season, team => team.passYards),
  rushAttempts: season => sumTeams(season, team => team.rushAttempts),
  rushYards: season => sumTeams(season, team => team.rushYards),
  rushYardsPerAttemptTimes100: season =>
    Math.round((100 * sumTeams(season, team => team.rushYards)) / sumTeams(season, team => team.rushAttempts)),
  sacked: season => sumTeams(season, team => team.sacked),
  interceptionsThrown: season => sumTeams(season, team => team.interceptionsThrown),
  fumblesLost: season => sumTeams(season, team => team.fumblesLost),
  firstDowns: season => sumTeams(season, team => team.firstDowns),
  punts: season => sumTeams(season, team => team.punts),
  puntYards: season => sumTeams(season, team => team.puntYards),
  kickoffTouchbacks: season => sumTeams(season, team => team.kickoffTouchbacks),
  onsideKicks: season => sumTeams(season, team => team.onsideKicks),
  fgAttempts: season => sumTeams(season, fgAttempts),
  fgMade: season => sumTeams(season, fgMade),
  xpAttempts: season => sumTeams(season, team => team.xpAttempts),
  twoPointAttempts: season => sumTeams(season, team => team.twoPointAttempts),
  penalties: season => sumTeams(season, team => team.penalties),
  penaltyYards: season => sumTeams(season, team => team.penaltyYards),
  timeoutsUsed: season =>
    season.games.reduce(
      (sum, game) => sum + (game.records.events ?? []).filter(e => e.eventName === 'timeout').length,
      0,
    ),
  overtimeGames: season =>
    season.games.filter(game => game.records.states.some((state: GameState) => state.period === 'OT')).length,
};

function sumTeams(season: Season, metric: (team: TeamStats) => number): number {
  return season.games.reduce((sum, game) => sum + game.stats.teams.reduce((s, team) => s + metric(team), 0), 0);
}

type Group = 'QB' | 'RB' | 'WR' | 'TE' | 'K';
const yards = 300;
const volume = 30;
const scores = 5;
const playerMetrics: Record<Group, Record<string, { value: (s: PlayerStats) => number; floor: number }>> = {
  QB: {
    passYards: { value: s => s.passYards, floor: yards },
    rushYards: { value: s => s.rushYards, floor: yards },
    passCompletions: { value: s => s.passCompletions, floor: volume },
    passAttempts: { value: s => s.passAttempts, floor: volume },
    passTouchdowns: { value: s => s.passTouchdowns, floor: scores },
    interceptionsThrown: { value: s => s.interceptionsThrown, floor: scores },
  },
  RB: {
    rushYards: { value: s => s.rushYards, floor: yards },
    receivingYards: { value: s => s.receivingYards, floor: yards },
    rushAttempts: { value: s => s.rushAttempts, floor: volume },
    rushTouchdowns: { value: s => s.rushTouchdowns, floor: scores },
    receptions: { value: s => s.receptions, floor: volume },
  },
  WR: {
    receivingYards: { value: s => s.receivingYards, floor: yards },
    receptions: { value: s => s.receptions, floor: volume },
    targets: { value: s => s.targets, floor: volume },
    receivingTouchdowns: { value: s => s.receivingTouchdowns, floor: scores },
  },
  TE: {
    receivingYards: { value: s => s.receivingYards, floor: yards },
    receptions: { value: s => s.receptions, floor: volume },
    targets: { value: s => s.targets, floor: volume },
    receivingTouchdowns: { value: s => s.receivingTouchdowns, floor: scores },
  },
  K: {
    fgAttempts: { value: fgAttempts, floor: 10 },
    fgMade: { value: fgMade, floor: 10 },
    ...Object.fromEntries(
      fgBands.flatMap(band => [
        [`fgAttempts${band}`, { value: (s: PlayerStats) => s[`fgAttempts${band}`], floor: scores }],
        [`fgMade${band}`, { value: (s: PlayerStats) => s[`fgMade${band}`], floor: scores }],
      ]),
    ),
    xpAttempts: { value: s => s.xpAttempts, floor: 10 },
    xpMade: { value: s => s.xpMade, floor: 10 },
  },
};

function group(player: Player): Group | undefined {
  if (player.detailedPosition === 'K') return 'K';
  return player.position === 'QB' || player.position === 'RB' || player.position === 'WR' || player.position === 'TE'
    ? player.position
    : undefined;
}

function seasonTotals(season: Season): Map<string, PlayerStats[]> {
  const byPlayer = new Map<string, PlayerStats[]>();
  for (const game of season.games)
    for (const stats of game.stats.players)
      byPlayer.set(stats.playerId, [...(byPlayer.get(stats.playerId) ?? []), stats]);
  return byPlayer;
}

const within = (value: number, baseline: number) =>
  baseline === 0 ? value === 0 : Math.abs(value - baseline) / Math.abs(baseline) <= GATE;
const percent = (value: number, baseline: number) =>
  baseline === 0 ? (value === 0 ? '0%' : 'n/a') : `${(((value - baseline) / baseline) * 100).toFixed(0)}%`;

const { values } = parseArgs({
  options: { seed: { type: 'string', default: '1' }, 'baseline-seed': { type: 'string' } },
});
const data = loadSeasonData();
const playersById = new Map<string, Player>(data.players.map(player => [player.playerId, player]));

function simulatedSeason(seed: number): Season {
  return {
    label: `simulated seed ${seed}`,
    games: data.scheduledGames.map(scheduledGame =>
      simulateGame({
        scheduledGame,
        players: data.players,
        seed,
        settings: { leagueId: 'SIM1' as LeagueId, periodSeconds: 900 },
      }),
    ),
  };
}

function legacySeason(): Season {
  return {
    label: 'legacy GameSim',
    games: listGameFiles(TRANSLATED_GAMES).map(file => {
      const records = gameFileRecords(readGameFile(file), data.players);
      return { records, stats: calculateGameStats(records) };
    }),
  };
}

const simulated = simulatedSeason(Number(values.seed));
const baseline = values['baseline-seed'] ? simulatedSeason(Number(values['baseline-seed'])) : legacySeason();
const lines: string[] = [];
let failed = 0;

lines.push(`# Calibration: ${simulated.label} against ${baseline.label}`, '');
lines.push(
  `${simulated.games.length} simulated Games, ${baseline.games.length} baseline Games. Gate ${GATE * 100}%.`,
  '',
);
lines.push(
  '## Teams',
  '',
  '| Metric | Baseline | Simulated | Difference | Gate |',
  '| --- | ---: | ---: | ---: | --- |',
);
for (const [name, metric] of Object.entries(teamMetrics)) {
  const [b, s] = [metric(baseline), metric(simulated)];
  const pass = within(s, b);
  if (!pass) failed++;
  lines.push(`| ${name} | ${b} | ${s} | ${percent(s, b)} | ${pass ? 'pass' : 'FAIL'} |`);
}

const baselineTotals = seasonTotals(baseline);
const simulatedTotals = seasonTotals(simulated);
const total = (games: PlayerStats[] | undefined, value: (s: PlayerStats) => number) =>
  (games ?? []).reduce((sum, stats) => sum + value(stats), 0);
lines.push('', '## Players', '');
lines.push(
  `A position's metric passes when at least ${PLAYER_SHARE * 100}% of its judged Players are within ${GATE * 100}%, ` +
    `with at least ${MIN_JUDGED} judged.`,
  '',
  '| Position | Metric | Floor | Judged | Within gate | Gate | Largest misses (baseline to simulated) |',
  '| --- | --- | ---: | ---: | ---: | --- | --- |',
);
for (const [position, metrics] of Object.entries(playerMetrics) as [Group, (typeof playerMetrics)[Group]][]) {
  const ids = [...baselineTotals.keys()].filter(id => {
    const player = playersById.get(id);
    return player && group(player) === position;
  });
  for (const [name, { value, floor }] of Object.entries(metrics)) {
    const judged = ids
      .map(id => ({ id, b: total(baselineTotals.get(id), value), s: total(simulatedTotals.get(id), value) }))
      .filter(entry => entry.b >= floor);
    const passing = judged.filter(entry => within(entry.s, entry.b)).length;
    const share = judged.length ? passing / judged.length : 0;
    const gate = judged.length < MIN_JUDGED ? 'n/a' : share >= PLAYER_SHARE ? 'pass' : 'FAIL';
    if (gate === 'FAIL') failed++;
    const misses = judged
      .sort((x, y) => Math.abs(y.s - y.b) / y.b - Math.abs(x.s - x.b) / x.b)
      .slice(0, 3)
      .map(entry => `${playersById.get(entry.id)?.playerName} ${entry.b} to ${entry.s}`)
      .join('; ');
    lines.push(
      `| ${position} | ${name} | ${floor} | ${judged.length} | ${(share * 100).toFixed(0)}% | ${gate} | ${misses} |`,
    );
  }
}
lines.push('', `${failed} gates failed.`);
console.log(lines.join('\n'));
