import type { PlayerMetrics } from '../src/game-stat-metrics.ts';

/** Exceptional stored metrics need a validated witness, not just a nullable Player reference. */
export const unassignedMetricEvidence = {
  penalties: {
    reason: 'An accepted Team foul counts even though it names no individual Player.',
    validation:
      'parseEvent requires Team-foul flags to omit Players; checkPenaltyGroups validates accepted enforcement.',
    witness: 'unnamed-accepted-foul',
  },
  penaltyYards: {
    reason: 'Enforcement yards for an accepted unnamed Team foul remain part of the full Team total.',
    validation: 'penaltyAccepted requires numeric enforcement yards; attribution follows its unnamed Team-foul flag.',
    witness: 'unnamed-accepted-foul',
  },
  safeties: {
    reason: 'A blocked-punt recovery can end in a safety without a named responsible final tackler.',
    validation:
      'The blocked-kick branch permits a playerless recovery-ending tackle before safety; only a named final tackler receives Player safety credit.',
    witness: 'blocked-punt-safety',
  },
} satisfies Partial<Record<keyof PlayerMetrics, { reason: string; validation: string; witness: string }>>;
