// Formation table, ported from GameSim. Each Formation counts the Players each side puts at each Depth Position.
import type { DepthPosition } from './composites.ts';

export type FormationKind = 'normal' | 'fieldGoal' | 'kickoff' | 'punt';
export interface Formation {
  offense: Partial<Record<DepthPosition, number>>;
  defense: Partial<Record<DepthPosition, number>>;
}

/** The first normal Formation, which each Team's starters fill. */
export const BASE_FORMATION: Formation = {
  offense: { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5 },
  defense: { DL: 4, LB: 2, CB: 3, S: 2 },
};

export const formations: Readonly<Record<FormationKind, readonly Formation[]>> = {
  // GameSim left out five-wide sets because they produced too many quarterback runs.
  normal: [
    BASE_FORMATION,
    { offense: { QB: 1, RB: 2, WR: 2, TE: 1, OL: 5 }, defense: { DL: 3, LB: 4, CB: 2, S: 2 } },
    { offense: { QB: 1, RB: 2, WR: 1, TE: 2, OL: 5 }, defense: { DL: 4, LB: 3, CB: 2, S: 2 } },
  ],
  fieldGoal: [{ offense: { K: 1, P: 1, OL: 9 }, defense: { DL: 6, LB: 3, S: 2 } }],
  kickoff: [{ offense: { K: 1, LB: 5, S: 3, CB: 2 }, defense: { KR: 2, LB: 5, S: 4 } }],
  punt: [{ offense: { P: 1, RB: 1, OL: 7, CB: 2 }, defense: { PR: 1, DL: 6, S: 4 } }],
};
