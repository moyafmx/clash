import type { checkGameRecords } from './game-records.ts';
import { emptyPlayerMetrics, type PlayerMetrics, teamMetricTotals, yardLongMetrics } from './game-stat-metrics.ts';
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

type Input = Parameters<typeof checkGameRecords>[0];
type Metric = keyof PlayerMetrics;
type Credit = { metric: Metric; teamId: TeamId; playerId: PlayerId | null; value: number; action: string };

/** Attribute recorded action; source record boundaries do not create new attempts. */
export function calculateMetrics(input: Input) {
  const credits: Credit[] = [];
  const credit = ({
    metric,
    event,
    playerId,
    value,
    action = String(event.playId),
  }: {
    metric: Metric;
    event: Event;
    playerId: PlayerId | null;
    value: number;
    action?: string;
  }) => {
    credits.push({ metric, teamId: event.possessionTeamId, playerId, value, action });
  };
  for (const play of input.plays) {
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
    let previous = '';
    let blocked = false;
    const actions = input.events
      .filter(
        e =>
          e.playId === play.playId &&
          e.isRecorded &&
          !['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset'].includes(e.eventName),
      )
      .sort((a, b) => a.eventOrder - b.eventOrder);
    for (const event of actions) {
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
        blocked = false;
      } else if (event.eventName === 'puntBlocked' || event.eventName === 'fieldGoalBlocked') {
        blocked = true;
      } else if (event.eventName === 'run' || event.eventName === 'kneel') {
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
        if (previous === 'dropback') {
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
      } else if (
        event.eventName === 'fumbleRecovered' ||
        event.eventName === 'puntRecovered' ||
        event.eventName === 'fieldGoalRecovered'
      ) {
        if (blocked && event.eventYards !== null) family = { kind: 'rush' };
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
      previous = event.eventName;
    }
  }
  return {
    player(playerId: PlayerId) {
      return summarize(credits.filter(c => c.playerId === playerId)).stats;
    },
    team(teamId: TeamId) {
      const teamCredits = credits.filter(c => c.teamId === teamId);
      const total = summarize(teamCredits);
      const unassigned = summarize(teamCredits.filter(c => c.playerId === null));
      return teamMetricTotals(total.stats, unassigned.stats, unassigned.longSeen);
    },
  };
}
function summarize(credits: readonly Credit[]) {
  const stats = emptyPlayerMetrics();
  const longSeen = new Set<Metric>();
  const candidates = new Map<string, { metric: Metric; value: number }>();
  for (const c of credits) {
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
  return { stats, longSeen };
}
