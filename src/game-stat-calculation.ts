import { directLongMetrics, teamMetricTotals, yardLongMetrics } from './game-stat-aggregation.ts';
import type { GameStatChronology } from './game-stat-chronology.ts';
import type { GameStatsInput } from './game-stat-contract.ts';
import type { MetricCredit } from './game-stat-credit.ts';
import { calculateDefenseCredits } from './game-stat-defense.ts';
import { emptyPlayerMetrics, type PlayerMetrics } from './game-stat-metrics.ts';
import { calculatePenaltyCredits } from './game-stat-penalties.ts';
import type { Event, PlayerId, TeamId } from './model.ts';

type ReturnPrefix = 'kickReturn' | 'puntReturn' | 'interceptionReturn' | 'fumbleReturn' | 'fieldGoalReturn';
type ReturnMetrics = {
  count: 'kickReturns' | 'puntReturns' | 'fumbleReturns' | 'fieldGoalReturns' | null;
  yards: `${ReturnPrefix}Yards`;
  touchdowns: `${ReturnPrefix}Touchdowns`;
};
const returnFamilies = {
  kickoffReturn: { count: 'kickReturns', yards: 'kickReturnYards', touchdowns: 'kickReturnTouchdowns' },
  onsideKickReturn: { count: 'kickReturns', yards: 'kickReturnYards', touchdowns: 'kickReturnTouchdowns' },
  puntReturn: { count: 'puntReturns', yards: 'puntReturnYards', touchdowns: 'puntReturnTouchdowns' },
  interceptionReturn: { count: null, yards: 'interceptionReturnYards', touchdowns: 'interceptionReturnTouchdowns' },
  fumbleReturn: { count: 'fumbleReturns', yards: 'fumbleReturnYards', touchdowns: 'fumbleReturnTouchdowns' },
  fieldGoalReturn: {
    count: 'fieldGoalReturns',
    yards: 'fieldGoalReturnYards',
    touchdowns: 'fieldGoalReturnTouchdowns',
  },
} satisfies Record<string, ReturnMetrics>;
function isReturnEvent(name: string): name is keyof typeof returnFamilies {
  return Object.hasOwn(returnFamilies, name);
}

type Input = GameStatsInput;
type Metric = keyof PlayerMetrics;
type Credit = MetricCredit;

/** Attribute recorded action; source record boundaries do not create new attempts. */
export function calculateMetrics(input: Input, chronology: GameStatChronology) {
  const credits: Credit[] = [];
  const credit = ({
    metric,
    event,
    playerId,
    value,
    action = String(event.playId),
    teamId = event.possessionTeamId,
  }: {
    metric: Metric;
    event: Event;
    playerId: PlayerId | null;
    value: number;
    action?: string;
    teamId?: TeamId;
  }) => {
    credits.push({ metric, teamId, playerId, value, action });
  };
  for (const [index, { play, recorded, state, actions }] of chronology.timeline.entries()) {
    for (const event of recorded) {
      if (event.eventName === 'extraPointKick' || event.eventName === 'extraPointGood') {
        credit({
          metric: event.eventName === 'extraPointKick' ? 'xpAttempts' : 'xpMade',
          event,
          playerId: event.mainPlayerId,
          value: 1,
        });
      } else if (event.eventName === 'fairCatch') {
        credit({ metric: 'fairCatches', event, playerId: event.mainPlayerId, value: 1 });
      } else if (event.eventName === 'kickoff' || event.eventName === 'onsideKick') {
        const kickoff = event.eventName === 'kickoff';
        const teamId = kickoff
          ? event.possessionTeamId === input.game.homeTeamId
            ? input.game.awayTeamId
            : input.game.homeTeamId
          : event.possessionTeamId;
        credit({
          metric: kickoff ? 'kickoffs' : 'onsideKicks',
          event,
          teamId,
          playerId: event.relatedPlayerId,
          value: 1,
        });
        if (kickoff) {
          credit({
            metric: 'kickoffYards',
            event,
            teamId,
            playerId: event.relatedPlayerId,
            value: -(event.eventYards ?? 0),
          });
          if (recorded.some(e => e.eventName === 'touchback'))
            credit({ metric: 'kickoffTouchbacks', event, teamId, playerId: event.relatedPlayerId, value: 1 });
        } else if (recorded.some(e => e.eventName === 'onsideKickSuccessful'))
          credit({ metric: 'onsideKicksRecovered', event, teamId, playerId: event.relatedPlayerId, value: 1 });
      } else if (event.eventName === 'punt') {
        credit({ metric: 'punts', event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'puntYards', event, playerId: event.mainPlayerId, value: event.eventYards ?? 0 });
        const blocked = recorded.some(e => e.eventName === 'puntBlocked');
        if (blocked) credit({ metric: 'puntsBlocked', event, playerId: event.mainPlayerId, value: 1 });
        const { awarded, touchback } = chronology.puntAward(index);
        if (touchback) credit({ metric: 'puntTouchbacks', event, playerId: event.mainPlayerId, value: 1 });
        if (
          !touchback &&
          !blocked &&
          awarded &&
          awarded.possessionTeamId !== event.possessionTeamId &&
          awarded.yardsToGoal > 80
        )
          credit({ metric: 'puntsInside20', event, playerId: event.mainPlayerId, value: 1 });
      } else if (event.eventName === 'fieldGoalKick') {
        const made = recorded.some(e => e.eventName === 'fieldGoalGood');
        const initial = state;
        const distance = made ? (play.yardGain ?? initial.yardsToGoal + 17) : initial.yardsToGoal + 17;
        const band =
          distance < 20
            ? '0To19'
            : distance < 30
              ? '20To29'
              : distance < 40
                ? '30To39'
                : distance < 50
                  ? '40To49'
                  : '50Plus';
        credit({ metric: `fgAttempts${band}`, event, playerId: event.mainPlayerId, value: 1 });
        if (made) {
          credit({ metric: `fgMade${band}`, event, playerId: event.mainPlayerId, value: 1 });
          credit({ metric: 'fgLong', event, playerId: event.mainPlayerId, value: distance });
        }
        if (recorded.some(e => e.eventName === 'fieldGoalBlocked'))
          credit({ metric: 'fgBlocked', event, playerId: event.mainPlayerId, value: 1 });
      }
    }
    if (play.playType === 'extraPoint' || play.playType === 'twoPointConversion') continue;
    if (play.playType === 'fumble') {
      credits.push({
        metric: 'fumblesLost',
        teamId: play.possessionTeamId,
        playerId: play.mainPlayerId,
        value: 1,
        action: String(play.playId),
      });
    }
    let family:
      | { kind: 'none' }
      | { kind: 'rush' }
      | { kind: 'pass'; passer: PlayerId | null }
      | ({ kind: 'return'; action: string } & ReturnMetrics) = { kind: 'none' };
    for (const { event, run, blocked, dropbackFumble, recovery, blockedRecoveryAdvance } of actions) {
      const yards = event.eventYards ?? 0;
      const name: string = event.eventName;
      if (isReturnEvent(name)) {
        family = { kind: 'return', ...returnFamilies[name], action: `${event.playId}:${event.eventOrder}` };
        if (family.count !== null)
          credit({ metric: family.count, event: event, playerId: event.mainPlayerId, value: 1, action: family.action });
        credit({
          metric: family.yards,
          event: event,
          playerId: event.mainPlayerId,
          value: yards,
          action: family.action,
        });
      } else if (event.eventName === 'possessionChange') {
        family = { kind: 'none' };
      } else if (run) {
        family = { kind: 'rush' };
        if (!blocked) credit({ metric: 'rushAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'rushYards', event: event, playerId: event.mainPlayerId, value: yards });
      } else if (event.eventName === 'passIncomplete' || event.eventName === 'interception') {
        credit({ metric: 'passAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
        if (event.eventName === 'passIncomplete')
          credit({ metric: 'targets', event: event, playerId: event.relatedPlayerId, value: 1 });
        else credit({ metric: 'interceptionsThrown', event: event, playerId: event.mainPlayerId, value: 1 });
      } else if (event.eventName === 'sack') {
        family = { kind: 'rush' };
        credit({ metric: 'sacked', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'sackedYards', event: event, playerId: event.mainPlayerId, value: -yards });
      } else if (event.eventName === 'fumble') {
        credit({ metric: 'fumbles', event: event, playerId: event.mainPlayerId, value: 1 });
        if (dropbackFumble) {
          family = { kind: 'rush' };
          credit({ metric: 'rushAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
          credit({ metric: 'rushYards', event: event, playerId: event.mainPlayerId, value: yards });
        }
      } else if (event.eventName === 'passComplete') {
        family = { kind: 'pass', passer: event.mainPlayerId };
        credit({ metric: 'passAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'passCompletions', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'passYards', event: event, playerId: event.mainPlayerId, value: yards });
        credit({ metric: 'targets', event: event, playerId: event.relatedPlayerId, value: 1 });
        credit({ metric: 'receptions', event: event, playerId: event.relatedPlayerId, value: 1 });
        credit({ metric: 'receivingYards', event: event, playerId: event.relatedPlayerId, value: yards });
      } else if (recovery) {
        if (blockedRecoveryAdvance) family = { kind: 'rush' };
        if (event.eventYards !== null) {
          if (family.kind === 'pass') {
            credit({ metric: 'passYards', event: event, playerId: family.passer, value: yards });
            credit({ metric: 'receivingYards', event: event, playerId: event.relatedPlayerId, value: yards });
          } else if (family.kind === 'rush')
            credit({ metric: 'rushYards', event: event, playerId: event.relatedPlayerId, value: yards });
          else if (family.kind === 'return')
            credit({
              metric: family.yards,
              event: event,
              playerId: event.relatedPlayerId,
              value: yards,
              action: family.action,
            });
        }
      } else if (event.eventName === 'touchdown') {
        if (family.kind === 'pass') {
          credit({ metric: 'passTouchdowns', event: event, playerId: family.passer, value: 1 });
          credit({ metric: 'receivingTouchdowns', event: event, playerId: event.mainPlayerId, value: 1 });
        } else if (family.kind === 'rush')
          credit({ metric: 'rushTouchdowns', event: event, playerId: event.mainPlayerId, value: 1 });
        else if (family.kind === 'return')
          credit({
            metric: family.touchdowns,
            event: event,
            playerId: event.mainPlayerId,
            value: 1,
            action: family.action,
          });
      }
    }
  }
  credits.push(...calculatePenaltyCredits(input), ...calculateDefenseCredits(input, chronology));
  return {
    player(playerId: PlayerId) {
      return summarize(credits.filter(c => c.playerId === playerId));
    },
    team(teamId: TeamId) {
      const teamCredits = credits.filter(c => c.teamId === teamId);
      const total = summarize(teamCredits);
      const unassigned = summarize(teamCredits.filter(c => c.playerId === null));
      return teamMetricTotals(total, unassigned);
    },
  };
}
function summarize(credits: readonly Credit[]) {
  const stats = emptyPlayerMetrics();
  const longSeen = new Set<Metric>();
  const candidates = new Map<string, { metric: Metric; value: number }>();
  for (const c of credits) {
    if (directLongMetrics.includes(c.metric)) {
      stats[c.metric] = longSeen.has(c.metric) ? Math.max(stats[c.metric], c.value) : c.value;
      longSeen.add(c.metric);
      continue;
    }
    stats[c.metric] += c.value;
    const metric = yardLongMetrics[c.metric];
    if (metric) {
      const key = `${c.action}:${c.playerId}:${metric}`;
      const candidate = candidates.get(key) ?? { metric, value: 0 };
      candidate.value += c.value;
      candidates.set(key, candidate);
    }
  }
  for (const { metric, value } of candidates.values()) {
    stats[metric] = longSeen.has(metric) ? Math.max(stats[metric], value) : value;
    longSeen.add(metric);
  }
  return stats;
}
