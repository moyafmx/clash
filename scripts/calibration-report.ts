// Compare one simulated set of Games with the 272 translated legacy Games, or with another simulated set.
// Team metrics are league totals over a set; Player metrics are each offensive Player's totals against his own.
// A value passes within 30%. A position's metric passes when at least 80% of its judged Players pass; a Player is
// judged on a metric only when his baseline total reaches the metric's volume floor.
// Usage: npm run sim:calibrate -- [--seed N] [--baseline-seed M]
import { parseArgs } from 'node:util';
import type { GameState, LeagueId, Player } from '../src/football-entities.ts';
import { gameFileRecords, listGameFiles, readGameFile } from '../src/game-files.ts';
import type { GameRecords, GameStatsResult } from '../src/game-records.ts';
import { loadSeasonData, simulateSeason } from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { TRANSLATED_GAMES } from './translated-games.ts';

const GATE = 0.3;
const PLAYER_SHARE = 0.8;
const MIN_JUDGED = 5;

type PlayerStats = GameStatsResult['players'][number];
type TeamStats = GameStatsResult['teams'][number];
interface GameSet {
  label: string;
  games: { records: GameRecords; stats: GameStatsResult }[];
}

const fgBands = ['0To19', '20To29', '30To39', '40To49', '50Plus'] as const;
const fgAttempts = (s: PlayerStats | TeamStats) => fgBands.reduce((sum, band) => sum + s[`fgAttempts${band}`], 0);
const fgMade = (s: PlayerStats | TeamStats) => fgBands.reduce((sum, band) => sum + s[`fgMade${band}`], 0);

const teamMetrics: Record<string, (gameSet: GameSet) => number> = {
  points: gameSet => sumTeams(gameSet, team => team.points),
  scrimmagePlays: gameSet => sumTeams(gameSet, team => team.passAttempts + team.rushAttempts + team.sacked),
  passAttempts: gameSet => sumTeams(gameSet, team => team.passAttempts),
  passCompletions: gameSet => sumTeams(gameSet, team => team.passCompletions),
  passYards: gameSet => sumTeams(gameSet, team => team.passYards),
  rushAttempts: gameSet => sumTeams(gameSet, team => team.rushAttempts),
  rushYards: gameSet => sumTeams(gameSet, team => team.rushYards),
  rushYardsPerAttemptTimes100: gameSet =>
    Math.round((100 * sumTeams(gameSet, team => team.rushYards)) / sumTeams(gameSet, team => team.rushAttempts)),
  sacked: gameSet => sumTeams(gameSet, team => team.sacked),
  interceptionsThrown: gameSet => sumTeams(gameSet, team => team.interceptionsThrown),
  fumblesLost: gameSet => sumTeams(gameSet, team => team.fumblesLost),
  firstDowns: gameSet => sumTeams(gameSet, team => team.firstDowns),
  punts: gameSet => sumTeams(gameSet, team => team.punts),
  puntYards: gameSet => sumTeams(gameSet, team => team.puntYards),
  kickoffTouchbacks: gameSet => sumTeams(gameSet, team => team.kickoffTouchbacks),
  onsideKicks: gameSet => sumTeams(gameSet, team => team.onsideKicks),
  fgAttempts: gameSet => sumTeams(gameSet, fgAttempts),
  fgMade: gameSet => sumTeams(gameSet, fgMade),
  ...Object.fromEntries(
    fgBands.flatMap(band => [
      [`fgAttempts${band}`, (gameSet: GameSet) => sumTeams(gameSet, team => team[`fgAttempts${band}`])],
      [`fgMade${band}`, (gameSet: GameSet) => sumTeams(gameSet, team => team[`fgMade${band}`])],
    ]),
  ),
  xpAttempts: gameSet => sumTeams(gameSet, team => team.xpAttempts),
  twoPointAttempts: gameSet => sumTeams(gameSet, team => team.twoPointAttempts),
  penalties: gameSet => sumTeams(gameSet, team => team.penalties),
  penaltyYards: gameSet => sumTeams(gameSet, team => team.penaltyYards),
  timeoutsUsed: gameSet =>
    gameSet.games.reduce((sum, game) => sum + game.records.events.filter(e => e.eventName === 'timeout').length, 0),
  overtimeGames: gameSet =>
    gameSet.games.filter(game => game.records.states.some((state: GameState) => state.period === 'OT')).length,
};

function sumTeams(gameSet: GameSet, metric: (team: TeamStats) => number): number {
  return gameSet.games.reduce((sum, game) => sum + game.stats.teams.reduce((s, team) => s + metric(team), 0), 0);
}

// Kickers are not judged one by one (operator decision, 2026-12-06): kicking is judged by set totals with the Teams.
type Group = 'QB' | 'RB' | 'WR' | 'TE';
/** The minimum baseline total for a Player to be judged on a metric with a null floor. */
const REPORT_ONLY_FLOOR = 5;
// Floors are the lowest totals at which two simulated sets with different seeds agree within the gate for at least the
// Player share (seeds 1 to 3, the higher of P5 and P8). Lower floors would judge backups whose legacy volume reflects
// who started. A null floor reports without gating: seed noise alone keeps those below the share.
const playerMetrics: Record<Group, Record<string, { value: (s: PlayerStats) => number; floor: number | null }>> = {
  QB: {
    passYards: { value: s => s.passYards, floor: 300 },
    rushYards: { value: s => s.rushYards, floor: 500 },
    passCompletions: { value: s => s.passCompletions, floor: 30 },
    passAttempts: { value: s => s.passAttempts, floor: 30 },
    passTouchdowns: { value: s => s.passTouchdowns, floor: 30 },
    interceptionsThrown: { value: s => s.interceptionsThrown, floor: null },
  },
  RB: {
    rushYards: { value: s => s.rushYards, floor: 100 },
    receivingYards: { value: s => s.receivingYards, floor: null },
    rushAttempts: { value: s => s.rushAttempts, floor: 30 },
    rushTouchdowns: { value: s => s.rushTouchdowns, floor: null },
    receptions: { value: s => s.receptions, floor: 30 },
  },
  WR: {
    receivingYards: { value: s => s.receivingYards, floor: 500 },
    receptions: { value: s => s.receptions, floor: 20 },
    targets: { value: s => s.targets, floor: 30 },
    receivingTouchdowns: { value: s => s.receivingTouchdowns, floor: null },
  },
  TE: {
    receivingYards: { value: s => s.receivingYards, floor: 700 },
    receptions: { value: s => s.receptions, floor: 30 },
    targets: { value: s => s.targets, floor: 30 },
    receivingTouchdowns: { value: s => s.receivingTouchdowns, floor: null },
  },
};

function group(player: Player): Group | undefined {
  return player.position === 'QB' || player.position === 'RB' || player.position === 'WR' || player.position === 'TE'
    ? player.position
    : undefined;
}

function gameSetTotals(gameSet: GameSet): Map<string, PlayerStats[]> {
  const byPlayer = new Map<string, PlayerStats[]>();
  for (const game of gameSet.games)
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

function simulatedGameSet(seed: number): GameSet {
  return {
    label: `simulated seed ${seed}`,
    games: simulateSeason({ data, seed, settings: { leagueId: 'SIM1' as LeagueId } }),
  };
}

function legacyGameSet(): GameSet {
  return {
    label: 'legacy GameSim',
    games: listGameFiles(TRANSLATED_GAMES).map(file => {
      const records = gameFileRecords(readGameFile(file), data.players);
      return { records, stats: calculateGameStats(records) };
    }),
  };
}

const simulated = simulatedGameSet(Number(values.seed));
const baseline = values['baseline-seed'] ? simulatedGameSet(Number(values['baseline-seed'])) : legacyGameSet();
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

const baselineTotals = gameSetTotals(baseline);
const simulatedTotals = gameSetTotals(simulated);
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
      .filter(entry => entry.b >= (floor ?? REPORT_ONLY_FLOOR));
    const passing = judged.filter(entry => within(entry.s, entry.b)).length;
    const share = judged.length ? passing / judged.length : 0;
    const gate = floor === null || judged.length < MIN_JUDGED ? 'report' : share >= PLAYER_SHARE ? 'pass' : 'FAIL';
    if (gate === 'FAIL') failed++;
    const misses = judged
      .sort((x, y) => Math.abs(y.s - y.b) / y.b - Math.abs(x.s - x.b) / x.b)
      .slice(0, 3)
      .map(entry => `${playersById.get(entry.id)?.playerName} ${entry.b} to ${entry.s}`)
      .join('; ');
    lines.push(
      `| ${position} | ${name} | ${floor ?? `${REPORT_ONLY_FLOOR}, not gated`} | ${judged.length} | ${(share * 100).toFixed(0)}% | ${gate} | ${misses} |`,
    );
  }
}
lines.push('', `${failed} gates failed.`);
console.log(lines.join('\n'));
