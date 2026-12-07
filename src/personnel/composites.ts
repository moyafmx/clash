// Composite and position ratings, ported from GameSim's COMPOSITE_WEIGHTS and position ratings (ovr.football.ts).
import type { BaseRatings } from '../football-entities.ts';

type Component = readonly [keyof BaseRatings | number, number];

const COMPOSITE_WEIGHTS = {
  passingAccuracy: [
    ['tha', 1],
    ['hgt', 0.2],
  ],
  passingDeep: [
    ['thp', 1],
    ['tha', 0.1],
    ['hgt', 0.2],
  ],
  passingVision: [
    ['thv', 1],
    ['hgt', 0.5],
  ],
  athleticism: [
    ['stre', 1],
    ['spd', 1],
    ['hgt', 0.2],
  ],
  rushing: [
    ['stre', 0.5],
    ['spd', 1],
    ['elu', 1],
  ],
  catching: [
    ['hgt', 0.2],
    ['hnd', 1],
  ],
  gettingOpen: [
    ['hgt', 1],
    ['spd', 0.25],
    ['rtr', 2],
    ['hnd', 1],
  ],
  speed: [['spd', 1]],
  passBlocking: [
    ['hgt', 0.5],
    ['stre', 1],
    ['spd', 0.2],
    ['pbk', 1],
  ],
  runBlocking: [
    ['hgt', 0.5],
    ['stre', 1],
    ['spd', 0.4],
    ['rbk', 1],
  ],
  passRushing: [
    ['hgt', 1],
    ['stre', 1],
    ['spd', 0.5],
    ['prs', 1],
    ['tck', 0.25],
  ],
  runStopping: [
    ['hgt', 0.5],
    ['stre', 1],
    ['spd', 0.5],
    ['rns', 1],
    ['tck', 0.4],
  ],
  passCoverage: [
    ['hgt', 0.1],
    ['spd', 1],
    ['pcv', 1],
  ],
  tackling: [
    ['spd', 1],
    ['stre', 1],
    ['tck', 2.5],
  ],
  avoidingSacks: [
    ['thv', 1],
    ['elu', 1],
    ['stre', 0.25],
  ],
  ballSecurity: [
    ['bsc', 1],
    ['stre', 0.2],
  ],
  endurance: [
    [50, 1],
    ['endu', 1],
  ],
  kickingPower: [['kpw', 1]],
  kickingAccuracy: [['kac', 1]],
  puntingPower: [['ppw', 1]],
  puntingAccuracy: [['pac', 1]],
} as const satisfies Record<string, readonly Component[]>;

export type CompositeName = keyof typeof COMPOSITE_WEIGHTS;
/** Each composite from 0 to 1. */
export type Composites = Readonly<Record<CompositeName, number>>;

const compositeNames = Object.keys(COMPOSITE_WEIGHTS) as CompositeName[];

export function composites(ratings: BaseRatings): Composites {
  return Object.fromEntries(
    compositeNames.map(name => {
      const components: readonly Component[] = COMPOSITE_WEIGHTS[name];
      let numerator = 0;
      let denominator = 0;
      for (const [component, weight] of components) {
        numerator += (typeof component === 'number' ? component : ratings[component]) * weight;
        denominator += 100 * weight;
      }
      return [name, Math.min(1, Math.max(0, numerator / denominator))];
    }),
  ) as Record<CompositeName, number>;
}

/** A spot on a Depth Chart: a Player Position, with safeties and defensive linemen grouped, or a return role. */
export type DepthPosition = 'QB' | 'RB' | 'WR' | 'TE' | 'OL' | 'DL' | 'LB' | 'CB' | 'S' | 'K' | 'P' | 'KR' | 'PR';
export const depthPositions: readonly DepthPosition[] = [
  'QB',
  'RB',
  'WR',
  'TE',
  'OL',
  'DL',
  'LB',
  'CB',
  'S',
  'K',
  'P',
  'KR',
  'PR',
];

/** Coefficients of each composite in a position rating; `constant` adds weight without value. */
const POSITION_TERMS: Record<DepthPosition, readonly (readonly [CompositeName | 'constant', number])[]> = {
  QB: [
    ['passingAccuracy', 3],
    ['passingDeep', 3],
    ['passingVision', 3],
    ['athleticism', 1],
    ['rushing', 1],
    ['avoidingSacks', 1],
    ['ballSecurity', 1],
    ['constant', -1.25],
  ],
  RB: [
    ['rushing', 10],
    ['catching', 2],
    ['gettingOpen', 1],
    ['passBlocking', 1],
    ['runBlocking', 1],
    ['ballSecurity', 1],
    ['constant', -1.25],
  ],
  WR: [
    ['catching', 5],
    ['gettingOpen', 5],
    ['rushing', 1],
    ['ballSecurity', 1],
    ['constant', 1.25],
  ],
  TE: [
    ['catching', 2],
    ['gettingOpen', 2],
    ['passBlocking', 2],
    ['runBlocking', 2],
    ['constant', -0.525],
  ],
  OL: [
    ['passBlocking', 3],
    ['runBlocking', 3],
    ['constant', 0.75],
  ],
  DL: [
    ['passRushing', 5],
    ['runStopping', 5],
    ['tackling', 1],
    ['constant', 0.25],
  ],
  LB: [
    ['passRushing', 2],
    ['runStopping', 2],
    ['passCoverage', 1],
    ['tackling', 4],
    ['constant', -0.75],
  ],
  CB: [
    ['passCoverage', 4.2],
    ['constant', 1],
  ],
  S: [
    ['passCoverage', 2],
    ['tackling', 1],
    ['constant', 0.1],
  ],
  K: [
    ['kickingPower', 1],
    ['kickingAccuracy', 1],
  ],
  P: [
    ['puntingPower', 1],
    ['puntingAccuracy', 1],
  ],
  KR: [
    ['speed', 4],
    ['rushing', -0.5],
    ['ballSecurity', 1],
  ],
  PR: [
    ['speed', 4],
    ['rushing', -0.5],
    ['ballSecurity', 2],
  ],
};

/** GameSim's rescaling to keep its pre-2021 rating scale: raw rating to adjustment, linear between knots. */
const FUDGE_KNOTS = [
  [40, -15],
  [52, -5],
  [59, 0],
  [62, 5],
  [68, 15],
] as const;

/** The adjustment at `raw`, held at the first and last knots beyond them. */
function fudge(raw: number): number {
  for (let index = FUDGE_KNOTS.length - 1; index >= 0; index--) {
    const [x0, y0] = FUDGE_KNOTS[index];
    const next = FUDGE_KNOTS[index + 1];
    if (raw >= x0) return next ? y0 + (raw - x0) * ((next[1] - y0) / (next[0] - x0)) : y0;
  }
  return FUDGE_KNOTS[0][1];
}

/** How well a Player plays a Depth Position, from 0 to 100, scaled as GameSim's overall ratings. */
export function positionRating(values: Composites, position: DepthPosition, ownPosition: DepthPosition): number {
  let sum = 0;
  let coefficients = 0;
  for (const [name, coefficient] of POSITION_TERMS[position]) {
    if (name !== 'constant') sum += coefficient * values[name];
    coefficients += coefficient;
  }
  const raw = (sum / coefficients) * 100;
  let rating = Math.min(100, Math.max(0, Math.round(raw + fudge(raw))));
  if (position === 'K' || position === 'P') rating = Math.round(rating * 0.75);
  if (ownPosition === 'QB' && (position === 'KR' || position === 'PR')) rating = Math.round(rating * 0.5);
  return rating;
}
