import type { checkGameRecords } from './game-records.ts';
import type { Event, PlayerId, TeamId } from './model.ts';
import { emptyOffensiveStats, type OffensiveStats, teamOffensiveTotals } from './offensive-metrics.ts';

type Input = Parameters<typeof checkGameRecords>[0];
type Metric = keyof OffensiveStats;
type Credit = { metric: Metric; teamId: TeamId; playerId: PlayerId | null; value: number; action: number };

/** Attribute recorded offensive action; source record boundaries do not create new attempts. */
export function calculateOffense(input: Input) {
  const credits: Credit[] = [];
  const credit = (metric: Metric, event: Event, playerId: PlayerId | null, value: number) => {
    credits.push({ metric, teamId: event.possessionTeamId, playerId, value, action: event.playId });
  };
  for (const play of input.plays) {
    if (play.playType === 'extraPoint' || play.playType === 'twoPointConversion') continue;
    if (play.playType === 'fumble') {
      credits.push({
        metric: 'fumblesLost',
        teamId: play.possessionTeamId,
        playerId: play.mainPlayerId,
        value: 1,
        action: play.playId,
      });
    }
    let family: { kind: 'none' } | { kind: 'rush' } | { kind: 'pass'; passer: PlayerId | null } = { kind: 'none' };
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
      if (event.eventName === 'possessionChange') {
        family = { kind: 'none' };
        blocked = false;
      } else if (event.eventName === 'puntBlocked' || event.eventName === 'fieldGoalBlocked') {
        blocked = true;
      } else if (event.eventName === 'run' || event.eventName === 'kneel') {
        family = { kind: 'rush' };
        if (!blocked) credit('rushAttempts', event, event.mainPlayerId, 1);
        credit('rushYards', event, event.mainPlayerId, yards);
      } else if (event.eventName === 'passIncomplete' || event.eventName === 'interception') {
        credit('passAttempts', event, event.mainPlayerId, 1);
        if (event.eventName === 'passIncomplete') credit('targets', event, event.relatedPlayerId, 1);
        else credit('interceptionsThrown', event, event.mainPlayerId, 1);
      } else if (event.eventName === 'sack') {
        family = { kind: 'rush' };
        credit('sacked', event, event.mainPlayerId, 1);
        credit('sackedYards', event, event.mainPlayerId, -yards);
      } else if (event.eventName === 'fumble') {
        credit('fumbles', event, event.mainPlayerId, 1);
        if (previous === 'dropback') {
          family = { kind: 'rush' };
          credit('rushAttempts', event, event.mainPlayerId, 1);
          credit('rushYards', event, event.mainPlayerId, yards);
        }
      } else if (event.eventName === 'passComplete') {
        family = { kind: 'pass', passer: event.mainPlayerId };
        credit('passAttempts', event, event.mainPlayerId, 1);
        credit('passCompletions', event, event.mainPlayerId, 1);
        credit('passYards', event, event.mainPlayerId, yards);
        credit('targets', event, event.relatedPlayerId, 1);
        credit('receptions', event, event.relatedPlayerId, 1);
        credit('receivingYards', event, event.relatedPlayerId, yards);
      } else if (
        event.eventName === 'fumbleRecovered' ||
        event.eventName === 'puntRecovered' ||
        event.eventName === 'fieldGoalRecovered'
      ) {
        if (blocked && event.eventYards !== null) family = { kind: 'rush' };
        if (event.eventYards !== null) {
          if (family.kind === 'pass') {
            credit('passYards', event, family.passer, yards);
            credit('receivingYards', event, event.relatedPlayerId, yards);
          } else if (family.kind === 'rush') credit('rushYards', event, event.relatedPlayerId, yards);
        }
      } else if (event.eventName === 'touchdown') {
        if (family.kind === 'pass') {
          credit('passTouchdowns', event, family.passer, 1);
          credit('receivingTouchdowns', event, event.mainPlayerId, 1);
        } else if (family.kind === 'rush') credit('rushTouchdowns', event, event.mainPlayerId, 1);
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
      return teamOffensiveTotals(total.stats, unassigned.stats, unassigned.longSeen);
    },
  };
}
function summarize(credits: readonly Credit[]) {
  const stats = emptyOffensiveStats();
  const longSeen = new Set<Metric>();
  const candidates = new Map<string, { metric: Metric; value: number }>();
  for (const c of credits) {
    stats[c.metric] += c.value;
    const metric =
      c.metric === 'passYards'
        ? 'passLong'
        : c.metric === 'receivingYards'
          ? 'receivingLong'
          : c.metric === 'rushYards'
            ? 'rushLong'
            : null;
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
