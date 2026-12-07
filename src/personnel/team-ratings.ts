// Ratings from a set of Players on Field, ported from GameSim's getCompositeFactor and getBlockingFactors. The same
// function gives Team Ratings from a Game's starters and On-Field Ratings from one Play's Players on Field.
import type { DepthPosition } from './composites.ts';
import type { RatedPlayer } from './depth-chart.ts';
import type { Lineup, PlayersOnField } from './players-on-field.ts';

export interface TeamRatings {
  receiving: number;
  rushing: number;
  passBlocking: number;
  runBlocking: number;
  passRushing: number;
  runStopping: number;
  passCoverage: number;
  tackling: number;
}

interface Factor {
  side: 'offense' | 'defense';
  positions: readonly DepthPosition[];
  order: DepthPosition;
  /** Weights that set the scale; bonus weights add value for extra Players without raising the denominator. */
  main: readonly number[];
  bonus: readonly number[];
  value: (rated: RatedPlayer) => number;
}

const blend = (order: DepthPosition, composite: keyof RatedPlayer['composites']) => (rated: RatedPlayer) =>
  (rated.positionRatings[order] / 100 + rated.composites[composite]) / 2;

const FACTORS: Record<keyof TeamRatings, Factor> = {
  receiving: {
    side: 'offense',
    positions: ['WR', 'TE', 'RB'],
    order: 'WR',
    main: [5, 3, 2],
    bonus: [0.5, 0.25],
    value: rated => rated.positionRatings.WR / 100,
  },
  rushing: {
    side: 'offense',
    positions: ['RB', 'WR', 'QB'],
    order: 'RB',
    main: [1],
    bonus: [0.1],
    value: blend('RB', 'rushing'),
  },
  passBlocking: {
    side: 'offense',
    positions: ['OL', 'TE', 'RB'],
    order: 'OL',
    main: [5, 4, 3, 3, 3],
    bonus: [1, 0.5],
    value: blend('OL', 'passBlocking'),
  },
  runBlocking: {
    side: 'offense',
    positions: ['OL', 'TE', 'RB'],
    order: 'OL',
    main: [5, 4, 3, 3, 3],
    bonus: [1, 0.5],
    value: blend('OL', 'runBlocking'),
  },
  passRushing: {
    side: 'defense',
    positions: ['DL', 'LB'],
    order: 'DL',
    main: [5, 4, 3, 2, 1],
    bonus: [],
    value: blend('DL', 'passRushing'),
  },
  runStopping: {
    side: 'defense',
    positions: ['DL', 'LB', 'S'],
    order: 'DL',
    main: [5, 4, 3, 2, 2, 1, 1],
    bonus: [0.5, 0.5],
    value: blend('DL', 'runStopping'),
  },
  passCoverage: {
    side: 'defense',
    positions: ['CB', 'S', 'LB'],
    order: 'CB',
    main: [5, 4, 3, 2, 1, 1],
    bonus: [0.5, 0.5],
    value: blend('CB', 'passCoverage'),
  },
  tackling: {
    side: 'defense',
    positions: ['DL', 'LB', 'S'],
    order: 'LB',
    main: [5, 4, 3, 2, 1],
    bonus: [],
    value: blend('LB', 'tackling'),
  },
};

function factor(lineup: Lineup, { positions, order, main, bonus, value }: Factor): number {
  const players = positions
    .flatMap(position => lineup.get(position) ?? [])
    .sort((a, b) => b.positionRatings[order] - a.positionRatings[order])
    .slice(0, main.length + bonus.length);
  if (players.length === 0) return 0;
  let numerator = 0;
  let denominator = 0;
  players.forEach((rated, index) => {
    const weight = (index < main.length ? main[index] : bonus[index - main.length]) as number;
    numerator += weight * value(rated);
    if (index < main.length) denominator += weight;
  });
  return numerator / denominator;
}

/** The offense's ratings from its Players on Field and the defense's from its own. */
export function teamRatings(onField: PlayersOnField): TeamRatings {
  const rate = (name: keyof TeamRatings) => factor(onField[FACTORS[name].side], FACTORS[name]);
  return {
    receiving: rate('receiving'),
    rushing: rate('rushing'),
    passBlocking: rate('passBlocking'),
    runBlocking: rate('runBlocking'),
    passRushing: rate('passRushing'),
    runStopping: rate('runStopping'),
    passCoverage: rate('passCoverage'),
    tackling: rate('tackling'),
  };
}
