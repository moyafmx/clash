import type { PlayerMetrics, TeamMetrics } from './game-stat-metrics.ts';

export const yardLongMetrics: Partial<Record<keyof PlayerMetrics, keyof PlayerMetrics>> = {
  passYards: 'passLong',
  receivingYards: 'receivingLong',
  rushYards: 'rushLong',
  kickReturnYards: 'kickReturnLong',
  puntReturnYards: 'puntReturnLong',
  interceptionReturnYards: 'interceptionReturnLong',
  fumbleReturnYards: 'fumbleReturnLong',
  fieldGoalReturnYards: 'fieldGoalReturnLong',
  puntYards: 'puntLong',
};
export const directLongMetrics: readonly (keyof PlayerMetrics)[] = ['fgLong'];
export function teamMetricTotals(
  total: PlayerMetrics,
  unassigned: PlayerMetrics,
): Omit<
  TeamMetrics,
  | 'firstDowns'
  | 'firstDownsRush'
  | 'firstDownsPass'
  | 'firstDownsPenalty'
  | 'thirdDownAttempts'
  | 'thirdDownConversions'
  | 'fourthDownAttempts'
  | 'fourthDownConversions'
  | 'twoPointAttempts'
  | 'twoPointMade'
  | 'drives'
  | 'driveStartYards'
  | 'timeOfPossession'
> {
  return {
    passAttempts: total.passAttempts,
    passCompletions: total.passCompletions,
    passYards: total.passYards,
    passTouchdowns: total.passTouchdowns,
    interceptionsThrown: total.interceptionsThrown,
    passLong: total.passLong,
    sacked: total.sacked,
    sackedYards: total.sackedYards,
    rushAttempts: total.rushAttempts,
    rushYards: total.rushYards,
    rushTouchdowns: total.rushTouchdowns,
    rushLong: total.rushLong,
    fumbles: total.fumbles,
    fumblesLost: total.fumblesLost,
    kickReturns: total.kickReturns,
    kickReturnYards: total.kickReturnYards,
    kickReturnTouchdowns: total.kickReturnTouchdowns,
    kickReturnLong: total.kickReturnLong,
    puntReturns: total.puntReturns,
    puntReturnYards: total.puntReturnYards,
    puntReturnTouchdowns: total.puntReturnTouchdowns,
    puntReturnLong: total.puntReturnLong,
    interceptionReturnYards: total.interceptionReturnYards,
    interceptionReturnTouchdowns: total.interceptionReturnTouchdowns,
    interceptionReturnLong: total.interceptionReturnLong,
    fumbleReturns: total.fumbleReturns,
    fumbleReturnYards: total.fumbleReturnYards,
    fumbleReturnTouchdowns: total.fumbleReturnTouchdowns,
    fumbleReturnLong: total.fumbleReturnLong,
    fieldGoalReturns: total.fieldGoalReturns,
    fieldGoalReturnYards: total.fieldGoalReturnYards,
    fieldGoalReturnTouchdowns: total.fieldGoalReturnTouchdowns,
    fieldGoalReturnLong: total.fieldGoalReturnLong,
    fgAttempts0To19: total.fgAttempts0To19,
    fgMade0To19: total.fgMade0To19,
    fgAttempts20To29: total.fgAttempts20To29,
    fgMade20To29: total.fgMade20To29,
    fgAttempts30To39: total.fgAttempts30To39,
    fgMade30To39: total.fgMade30To39,
    fgAttempts40To49: total.fgAttempts40To49,
    fgMade40To49: total.fgMade40To49,
    fgAttempts50Plus: total.fgAttempts50Plus,
    fgMade50Plus: total.fgMade50Plus,
    fgBlocked: total.fgBlocked,
    fgLong: total.fgLong,
    xpAttempts: total.xpAttempts,
    xpMade: total.xpMade,
    kickoffs: total.kickoffs,
    kickoffYards: total.kickoffYards,
    kickoffTouchbacks: total.kickoffTouchbacks,
    onsideKicks: total.onsideKicks,
    onsideKicksRecovered: total.onsideKicksRecovered,
    punts: total.punts,
    puntYards: total.puntYards,
    puntLong: total.puntLong,
    puntsInside20: total.puntsInside20,
    puntTouchbacks: total.puntTouchbacks,
    puntsBlocked: total.puntsBlocked,
    fairCatches: total.fairCatches,
    penalties: total.penalties,
    penaltyYards: total.penaltyYards,
    tacklesSolo: total.tacklesSolo,
    tacklesAssisted: total.tacklesAssisted,
    tacklesForLoss: total.tacklesForLoss,
    sacks: total.sacks,
    interceptions: total.interceptions,
    forcedFumbles: total.forcedFumbles,
    fumbleRecoveries: total.fumbleRecoveries,
    safeties: total.safeties,
    unassignedPenalties: unassigned.penalties,
    unassignedPenaltyYards: unassigned.penaltyYards,
    unassignedSafeties: unassigned.safeties,
    netPassYards: total.passYards - total.sackedYards,
    totalYards: total.passYards - total.sackedYards + total.rushYards,
    turnovers: total.interceptionsThrown + total.fumblesLost,
  };
}
