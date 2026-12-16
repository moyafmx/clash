// Punts.
import { at, longSnapper } from '../personnel.ts';
import { bound } from '../random.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { type ActionContext, ActionLog, type GeneratedAction } from './action.ts';
import { blockChance, blocker } from './blocked-kick.ts';
import { type FumbleTable, fumbleTuning, returnFumble } from './fumble.ts';
import { endCarry } from './tackle.ts';

const PUNT_BLOCK_RATE = 0.005;

export function generatePunt(context: ActionContext, state: GameStateValues): GeneratedAction {
  const { random, offense, defense } = context;
  const log = new ActionLog();
  const punter = at(offense.lineup, 'P');
  log.add({ eventName: 'snap', possessionTeamId: offense.team, main: punter, related: longSnapper(offense.lineup) });
  if (random.next() < blockChance(context, 'punt', PUNT_BLOCK_RATE)) {
    log.addSeconds(random.int(2, 4));
    log.add({
      eventName: 'punt',
      possessionTeamId: offense.team,
      main: punter,
      eventYards: Math.max(-15, state.yardsToGoal - 99),
    });
    log.add({
      eventName: 'puntBlocked',
      possessionTeamId: offense.team,
      main: punter,
      related: blocker(context, 'punt'),
    });
    log.add({ eventName: 'possessionChange', possessionTeamId: offense.team });
    return log.finish(state.clockSecondsRemaining);
  }
  const { yardsToGoal } = state;
  const band = bands.find(row => yardsToGoal >= row.min);
  if (!band) throw new RangeError('Invalid yards to goal for Punt');
  const accuracy = punter.composites.puntingAccuracy - 0.55;
  const outcome = random.choice(outcomes, name => {
    const weight = band[name][0];
    // Return fouls remove more returns than other outcomes from the unpenalized sample.
    if (name === 'puntReturn') return weight * 1.2;
    if (name === 'touchback') return weight * (1 - accuracy);
    if (name === 'puntDowned') return weight * (1 + accuracy);
    return weight;
  });
  let distance = yardsToGoal;
  if (outcome !== 'touchback') {
    const [, mean, spread] = band[outcome];
    const power = (punter.composites.puntingPower - 0.7) * 15;
    const target = Math.min(yardsToGoal - 1, mean + power);
    distance = bound(Math.round(random.truncGauss(target, spread, 0, 90)), 0, yardsToGoal - 1);
  }
  log.addSeconds(random.int(5, 9));
  log.add({ eventName: 'punt', possessionTeamId: offense.team, main: punter, eventYards: distance });
  const returner = at(defense.lineup, 'PR');
  const receiver = outcome === 'fairCatch' || outcome === 'puntReturn' ? returner : undefined;
  log.add({ eventName: 'possessionChange', possessionTeamId: offense.team, related: receiver });
  if (outcome === 'puntReturn') generateReturn(context, log, 100 - yardsToGoal + distance);
  else if (outcome === 'fairCatch') log.add({ eventName: outcome, possessionTeamId: defense.team, main: returner });
  else
    log.add({
      eventName: outcome,
      possessionTeamId: defense.team,
      related:
        outcome === 'puntDowned'
          ? random.choice(
              [...offense.lineup.values()].flat().filter(p => p !== punter),
              p => p.composites.speed,
            )
          : punter,
    });
  return log.finish(state.clockSecondsRemaining);
}

// 2023–25 regular seasons. Each tuple holds count, mean kick yards and standard deviation.
// Touchbacks always travel exactly to the goal line.
const outcomes = ['touchback', 'fairCatch', 'puntDowned', 'puntOutbounds', 'puntReturn'] as const;
const bands = [
  {
    min: 85,
    touchback: [0],
    fairCatch: [92, 47.7, 5.7],
    puntDowned: [36, 48.0, 12.6],
    puntOutbounds: [47, 41.4, 10.6],
    puntReturn: [334, 53.7, 7.6],
  },
  {
    min: 80,
    touchback: [4],
    fairCatch: [74, 48.5, 5.8],
    puntDowned: [28, 45.4, 9.6],
    puntOutbounds: [35, 42.1, 10.3],
    puntReturn: [221, 53.0, 6.7],
  },
  {
    min: 75,
    touchback: [6],
    fairCatch: [115, 47.9, 5.8],
    puntDowned: [36, 46.3, 13.6],
    puntOutbounds: [56, 44.1, 11.2],
    puntReturn: [327, 52.9, 7.0],
  },
  {
    min: 70,
    touchback: [20],
    fairCatch: [176, 47.0, 5.9],
    puntDowned: [65, 47.4, 10.5],
    puntOutbounds: [74, 43.8, 12.1],
    puntReturn: [439, 52.6, 6.9],
  },
  {
    min: 65,
    touchback: [38],
    fairCatch: [219, 46.9, 5.6],
    puntDowned: [80, 50.0, 10.5],
    puntOutbounds: [89, 44.3, 10.2],
    puntReturn: [362, 51.9, 6.5],
  },
  {
    min: 60,
    touchback: [73],
    fairCatch: [195, 45.9, 5.3],
    puntDowned: [85, 48.9, 10.0],
    puntOutbounds: [82, 44.6, 9.4],
    puntReturn: [282, 49.7, 5.9],
  },
  {
    min: 55,
    touchback: [75],
    fairCatch: [222, 43.9, 4.1],
    puntDowned: [67, 45.6, 9.0],
    puntOutbounds: [81, 40.2, 8.6],
    puntReturn: [145, 46.4, 4.6],
  },
  {
    min: 50,
    touchback: [87],
    fairCatch: [228, 40.5, 3.4],
    puntDowned: [72, 44.1, 6.2],
    puntOutbounds: [58, 39.4, 8.0],
    puntReturn: [70, 42.9, 4.4],
  },
  {
    min: 0,
    touchback: [141],
    fairCatch: [311, 34.1, 4.2],
    puntDowned: [199, 37.6, 5.5],
    puntOutbounds: [73, 33.8, 6.7],
    puntReturn: [49, 35.0, 5.2],
  },
] as const;

// Outcomes of 2,229 returns. Gains are the midpoints in probability of 20 equal quantile bands.
const returnOutcomes = [
  { kind: 'touchdown', count: 28 },
  { kind: 'loss', count: 72 },
  { kind: 'zero', count: 156 },
  { kind: 'gain', count: 1973 },
] as const;
const nonScoringReturns = returnOutcomes.reduce(
  (sum, outcome) => (outcome.kind === 'touchdown' ? sum : sum + outcome.count),
  0,
);
const returnFumbles = 38;
const fumbleRate = returnFumbles / nonScoringReturns;
// 15 of the fumbles were lost.
const RETURN_FUMBLES: FumbleTable = { WR: { rate: 1.75, lost: 0.35 }, other: { rate: 1, lost: 15 / returnFumbles } };
const outOfBoundsRate = 510 / (nonScoringReturns - returnFumbles);
const losses = [
  { yards: 1, count: 25 },
  { yards: 2, count: 24 },
  { yards: 3, count: 13 },
  { yards: 4, count: 4 },
  { yards: 5, count: 5 },
  { yards: 10, count: 1 },
];
const gains = [1, 3, 4, 5, 6, 7, 7, 8, 9, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 32];

function generateReturn(context: ActionContext, log: ActionLog, ahead: number) {
  const { random, offense, defense } = context;
  const returner = at(defense.lineup, 'PR');
  const coverage = [...offense.lineup.values()].flat();
  const tackling = coverage.reduce((sum, p) => sum + p.composites.tackling, 0) / coverage.length;
  const advantage = returner.composites.rushing - tackling - 0.3;
  const outcome = random.choice(
    returnOutcomes,
    o => o.count * (o.kind === 'touchdown' ? Math.max(0, 1 + advantage) : 1),
  );
  let yards: number;
  if (outcome.kind === 'touchdown') yards = ahead;
  else if (outcome.kind === 'loss') yards = -random.choice(losses, l => l.count).yards;
  else if (outcome.kind === 'zero') yards = 0;
  else yards = bound(Math.round(random.choice(gains) + 5 * advantage), 1, ahead - 1);
  // Punt return safeties are excluded.
  yards = Math.max(yards, 1 - (100 - ahead));
  log.addSeconds(Math.abs(yards) / 8);
  log.add({ eventName: 'puntReturn', possessionTeamId: defense.team, main: returner, eventYards: yards });
  const tuning = fumbleTuning(RETURN_FUMBLES, returner);
  if (yards === ahead) log.add({ eventName: 'touchdown', possessionTeamId: defense.team, main: returner });
  else if (random.chance(tuning.rate * fumbleRate * (1.7 - returner.composites.ballSecurity)))
    returnFumble(context, log, returner, ahead - yards, tuning.lost);
  else
    endCarry(context, log, {
      carrier: returner,
      carrying: defense,
      tackling: offense,
      stopsClock: random.chance(outOfBoundsRate),
    });
}
