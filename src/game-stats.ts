import type { Event, GameState, PlayerGameStats, PlayerId, TeamId } from './football-entities.ts';
import { checkGameRecords, type GameRecords, type GameStatsResult } from './game-records.ts';
import { emptyPlayerMetrics, type PlayerMetrics, type TeamMetrics } from './game-stat-metrics.ts';
import { foulTypes, isFoulType } from './penalties.ts';
import { isContinuationFumble } from './play-types.ts';

type MetricCredit = {
  metric: keyof PlayerMetrics;
  teamId: TeamId;
  playerId: PlayerId | null;
  value: number;
  action: string;
};

/** Calculate Player and Team metrics from one validated, completed Game and current rosters. */
export function calculateGameStats(input: GameRecords): GameStatsResult {
  checkGameRecords({ ...input, isComplete: true });
  const { game } = input;
  if (new Set(input.players.map(player => player.playerId)).size !== input.players.length)
    throw new RangeError('Duplicate Player in Team Rosters');
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const final = states.find(state => state.playId === 999);
  if (!final) throw new RangeError('Completed Game requires a final Game State');
  const chronology = gameStatChronology(input);
  const metrics = calculateMetrics(input, chronology);
  const advancement = calculateAdvancementStats(input, chronology);
  const possession = calculatePossessionStats(input, chronology);
  const periods: readonly GameState['period'][] = ['Q1', 'Q2', 'Q3', 'Q4', 'OT'];
  const teams = [game.homeTeamId, game.awayTeamId].map((teamId, index) => {
    const score = (state: GameState) => (teamId === game.homeTeamId ? state.homeScore : state.awayScore);
    const points = periods.map(period => {
      const start = states.findIndex(state => state.period === period);
      if (start === -1) return 0;
      const next = states.slice(start + 1).find(state => state.period !== period) ?? final;
      return score(next) - score(states[start]);
    });
    return {
      gameId: game.gameId,
      week: game.week,
      teamId,
      opponentTeamId: teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId,
      ...metrics.team(teamId),
      ...advancement.team(teamId),
      drives: possession[index].drives,
      driveStartYards: possession[index].driveStartYards,
      timeOfPossession: possession[index].timeOfPossession,
      points: score(final),
      pointsQ1: points[0],
      pointsQ2: points[1],
      pointsQ3: points[2],
      pointsQ4: points[3],
      pointsOt: points[4],
    };
  });
  const players = input.players
    .filter(player => player.teamId === game.homeTeamId || player.teamId === game.awayTeamId)
    .sort((a, b) => a.playerId.localeCompare(b.playerId))
    .map(player => {
      const stats = {
        gameId: game.gameId,
        week: game.week,
        playerId: player.playerId,
        teamId: player.teamId,
        opponentTeamId: player.teamId === game.homeTeamId ? game.awayTeamId : game.homeTeamId,
        ...metrics.player(player.playerId),
        snaps: null,
      };
      const gamesPlayed = Object.entries(stats).some(
        ([key, value]) => key !== 'week' && key !== 'snaps' && typeof value === 'number' && value !== 0,
      )
        ? 1
        : 0;
      return { ...stats, gamesPlayed } satisfies PlayerGameStats;
    });
  return { players, teams };
}

const bookkeeping = new Set(['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset']);
const recoveries = new Set(['fumbleRecovered', 'puntRecovered', 'fieldGoalRecovered']);
const otherMovement = new Set([
  'sack',
  'fumble',
  'fumbleLost',
  'possessionChange',
  'passComplete',
  'puntReturn',
  'kickoffReturn',
  'onsideKickReturn',
  'interceptionReturn',
  'fumbleReturn',
  'fieldGoalReturn',
]);

function recordedMovement(recorded: readonly Event[]) {
  const actions = recorded
    .filter(event => !bookkeeping.has(event.eventName))
    .sort((a, b) => a.eventOrder - b.eventOrder);
  let blocked = false;
  let movement: Event | undefined;
  return actions.map((event, index) => {
    const previous = actions[index - 1];
    const next = actions[index + 1];
    const name = event.eventName;
    if (name === 'possessionChange') blocked = false;
    if (name === 'puntBlocked' || name === 'fieldGoalBlocked') blocked = true;
    const run = name === 'run' || name === 'kneel';
    const recovery = recoveries.has(name);
    const facts = {
      event,
      previous,
      next,
      movement,
      run,
      recovery,
      blocked,
      dropbackFumble: name === 'fumble' && previous?.eventName === 'dropback',
      blockedRecoveryAdvance: recovery && blocked && event.eventYards !== null,
    };
    if (run || recovery || otherMovement.has(name)) movement = event;
    return facts;
  });
}

function gameStatChronology(input: GameRecords) {
  const plays = [...input.plays].sort((a, b) => a.playId - b.playId);
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const events = new Map<number, Event[]>();
  for (const event of input.events) {
    const group = events.get(event.playId);
    if (group) group.push(event);
    else events.set(event.playId, [event]);
  }
  const followingState = (id: number) => states.find(state => state.playId > id);
  let endClock = 0;
  const timeline = plays.map((play, index) => {
    const previousPlay = plays[index - 1];
    const all = events.get(play.playId) ?? [];
    const previousEvents = events.get(previousPlay?.playId) ?? [];
    const recorded = all.filter(event => event.isRecorded);
    const continuation = isContinuationFumble({ play, events: all, previousPlay, previousEvents });
    const linkedEnforcement =
      play.playType === 'penalty' &&
      !recorded.some(event => event.eventName === 'flag') &&
      previousEvents.some(event => event.isRecorded && event.eventName === 'flag');
    const state = states.find(state => state.playId === play.playId);
    if (!state) throw new RangeError(`Missing initial state for Play ${play.playId}`);
    endClock = (continuation ? endClock : state.clockSecondsRemaining) - play.playDurationSeconds;
    return { play, state, recorded, actions: recordedMovement(recorded), continuation, linkedEnforcement, endClock };
  });
  return {
    timeline,
    followingState,
    puntAward(index: number) {
      let touchback = false;
      for (let cursor = index; ; cursor++) {
        const current = timeline[cursor];
        touchback ||= current.recorded.some(event => event.eventName === 'touchback');
        const next = timeline[cursor + 1];
        if (!next?.continuation && !next?.linkedEnforcement)
          return { touchback, awarded: followingState(current.play.playId) };
      }
    },
  };
}

type GameStatChronology = ReturnType<typeof gameStatChronology>;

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

type Metric = keyof PlayerMetrics;

/** Attribute recorded action; source record boundaries do not create new attempts. */
function calculateMetrics(input: GameRecords, chronology: GameStatChronology) {
  const credits: MetricCredit[] = [];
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
function summarize(credits: readonly MetricCredit[]) {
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

const yardLongMetrics: Partial<Record<keyof PlayerMetrics, keyof PlayerMetrics>> = {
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
const directLongMetrics: readonly (keyof PlayerMetrics)[] = ['fgLong'];
function teamMetricTotals(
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

interface AcceptedFoul {
  playId: number;
  flagPlayId: number;
  teamId: TeamId;
  playerId: PlayerId | null;
  yards: number;
}

/** Attribute accepted outcomes to their own flags, or the preceding action's flags. */
function getAcceptedFouls(input: GameRecords): AcceptedFoul[] {
  const other = (teamId: TeamId) => (teamId === input.game.homeTeamId ? input.game.awayTeamId : input.game.homeTeamId);
  const flagTeam = (flag: Event): TeamId => {
    if (flag.mainPlayerId !== null) return flag.possessionTeamId;
    if (flag.relatedPlayerId !== null && flag.relatedPlayerTeamId !== null) return flag.relatedPlayerTeamId;
    return isFoulType(flag.eventDetails) && foulTypes[flag.eventDetails] === 'defense'
      ? other(flag.possessionTeamId)
      : flag.possessionTeamId;
  };
  return input.events
    .filter(event => event.isRecorded && event.eventName === 'penaltyAccepted')
    .sort((a, b) => a.playId - b.playId || a.eventOrder - b.eventOrder)
    .map(accepted => {
      const own = input.events.filter(
        event => event.playId === accepted.playId && event.isRecorded && event.eventName === 'flag',
      );
      const play = input.plays.find(play => play.playId === accepted.playId);
      const flags = (
        own.length || play?.playType !== 'penalty'
          ? own
          : input.events.filter(
              event => event.playId === accepted.playId - 1 && event.isRecorded && event.eventName === 'flag',
            )
      ).sort((a, b) => a.eventOrder - b.eventOrder);
      const yards = accepted.eventYards ?? 0;
      const penalizedTeam = yards < 0 ? accepted.possessionTeamId : other(accepted.possessionTeamId);
      const selected =
        flags.length === 1 || yards === 0 ? flags[0] : flags.find(flag => flagTeam(flag) === penalizedTeam);
      if (!selected) throw new RangeError('Accepted penalty has no matching flag');
      return {
        playId: accepted.playId,
        flagPlayId: selected.playId,
        teamId: flagTeam(selected),
        playerId: selected.mainPlayerId ?? selected.relatedPlayerId,
        yards: Math.abs(yards),
      };
    });
}

function calculatePenaltyCredits(input: GameRecords): MetricCredit[] {
  return getAcceptedFouls(input).flatMap(foul => [
    { metric: 'penalties', teamId: foul.teamId, playerId: foul.playerId, value: 1, action: String(foul.playId) },
    {
      metric: 'penaltyYards',
      teamId: foul.teamId,
      playerId: foul.playerId,
      value: foul.yards,
      action: String(foul.playId),
    },
  ]);
}

/** Defensive action credit follows its actual movement and ending, never the whole Play label. */
function calculateDefenseCredits(input: GameRecords, chronology: GameStatChronology): MetricCredit[] {
  const credits: MetricCredit[] = [];
  const other = (teamId: TeamId) => (teamId === input.game.homeTeamId ? input.game.awayTeamId : input.game.homeTeamId);
  const credit = ({
    metric,
    event,
    playerId,
    teamId = other(event.possessionTeamId),
  }: {
    metric: MetricCredit['metric'];
    event: Event;
    playerId: MetricCredit['playerId'];
    teamId?: TeamId;
  }) => credits.push({ metric, teamId, playerId, value: 1, action: String(event.playId) });
  for (const { play, actions } of chronology.timeline) {
    if (play.playType === 'extraPoint' || play.playType === 'twoPointConversion') continue;
    for (const { event, previous, next, movement } of actions) {
      if (event.eventName === 'sack') {
        credit({ metric: 'sacks', event, playerId: event.relatedPlayerId });
        credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
        if (next?.eventName === 'fumble') credit({ metric: 'tacklesSolo', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'interception') {
        credit({ metric: 'interceptions', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'fumble' && event.relatedPlayerId !== null) {
        credit({ metric: 'forcedFumbles', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'fumbleRecovered' || event.eventName === 'fumbleLost') {
        credit({
          metric: 'fumbleRecoveries',
          event,
          playerId: event.relatedPlayerId,
          teamId: event.eventName === 'fumbleRecovered' ? event.possessionTeamId : other(event.possessionTeamId),
        });
      } else if (event.eventName === 'tackleAssist') {
        credit({ metric: 'tacklesAssisted', event, playerId: event.relatedPlayerId });
        if (
          (movement?.eventName === 'run' && movement.eventYards !== null && movement.eventYards < 0) ||
          (movement?.eventName === 'sack' && movement.relatedPlayerId !== event.relatedPlayerId)
        )
          credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
      } else if (
        (event.eventName === 'tackleInbounds' || event.eventName === 'tackleOutbounds') &&
        event.relatedPlayerId !== null
      ) {
        credit({
          metric: previous?.eventName === 'tackleAssist' ? 'tacklesAssisted' : 'tacklesSolo',
          event,
          playerId: event.relatedPlayerId,
        });
        if (movement?.eventName === 'run' && movement.eventYards !== null && movement.eventYards < 0)
          credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'safety') {
        const tackler =
          previous?.eventName === 'tackleInbounds' || previous?.eventName === 'tackleOutbounds'
            ? previous.relatedPlayerId
            : null;
        credit({ metric: 'safeties', event, playerId: tackler });
      }
    }
  }
  return credits;
}

type AdvancementStats = Pick<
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
>;
const empty = (): AdvancementStats => ({
  firstDowns: 0,
  firstDownsRush: 0,
  firstDownsPass: 0,
  firstDownsPenalty: 0,
  thirdDownAttempts: 0,
  thirdDownConversions: 0,
  fourthDownAttempts: 0,
  fourthDownConversions: 0,
  twoPointAttempts: 0,
  twoPointMade: 0,
});

/** Credit observable awards; a resulting first down alone cannot establish two awards. */
function calculateAdvancementStats(input: GameRecords, chronology: GameStatChronology) {
  const home = empty();
  const away = empty();
  const team = (id: TeamId) => (id === input.game.homeTeamId ? home : away);
  const initialState = (playId: number) => chronology.timeline.find(row => row.play.playId === playId)?.state;
  const { followingState } = chronology;
  const fouls = getAcceptedFouls(input);
  const actionAwards = new Set<number>();
  for (const [index, { play, state: initial, actions }] of chronology.timeline.entries()) {
    const stats = team(play.possessionTeamId);
    if (play.playType === 'twoPointConversion') {
      stats.twoPointAttempts++;
      if (actions.some(({ event }) => event.eventName === 'twoPointConversionGood')) stats.twoPointMade++;
      continue;
    }
    if (play.playType === 'extraPoint') continue;
    const next = followingState(play.playId);
    if (!next) throw new RangeError('Missing following Game State');
    const nextPlay = chronology.timeline[index + 1]?.play;
    const changes = actions.some(({ event }) => event.eventName === 'possessionChange');
    let family: 'rush' | 'pass' | null = null;
    let gain = 0;
    let attempt = false;
    let touchdown = false;
    for (const { event, run, blocked, dropbackFumble, recovery, blockedRecoveryAdvance } of actions) {
      if (event.eventName === 'possessionChange') break;
      if (['passIncomplete', 'interception', 'sack'].includes(event.eventName)) attempt = true;
      if (event.eventName === 'passComplete') {
        family = 'pass';
        attempt = true;
        gain += event.eventYards ?? 0;
      } else if (run || dropbackFumble) {
        family = 'rush';
        if (!blocked) attempt = true;
        gain += event.eventYards ?? 0;
      } else if (event.eventName === 'sack') {
        family = 'rush';
        gain += event.eventYards ?? 0;
      } else if (recovery) {
        if (blockedRecoveryAdvance) family = 'rush';
        if (family !== null) gain += event.eventYards ?? 0;
      } else if (event.eventName === 'touchdown' && family !== null) touchdown = true;
    }
    const relatedFouls = fouls.filter(foul => foul.flagPlayId === play.playId || foul.playId === play.playId);
    const replayed = relatedFouls.some(foul => {
      const award = followingState(foul.playId);
      return (
        foul.teamId === play.possessionTeamId &&
        award?.possessionTeamId === play.possessionTeamId &&
        award.down === initial.down
      );
    });
    const defensiveFoul = relatedFouls.some(foul => foul.teamId !== play.possessionTeamId);
    const reached = initial.yardsToDown !== null && gain >= initial.yardsToDown;
    const observedReset =
      next.possessionTeamId === play.possessionTeamId &&
      next.down === 1 &&
      nextPlay?.driveNumber === play.driveNumber &&
      play.driveNumber !== null;
    const periodEnded = next.playId === 999 || next.period !== initial.period;
    const first =
      initial.down !== null &&
      family !== null &&
      !changes &&
      !replayed &&
      (touchdown || (observedReset && (reached || !defensiveFoul)) || (periodEnded && reached));
    if (first) {
      actionAwards.add(play.playId);
      if (family === 'pass') stats.firstDownsPass++;
      else stats.firstDownsRush++;
    }
    if (attempt && !replayed && initial.down === 3) {
      stats.thirdDownAttempts++;
      if (first) stats.thirdDownConversions++;
    }
    if (attempt && !replayed && initial.down === 4) {
      stats.fourthDownAttempts++;
      if (first) stats.fourthDownConversions++;
    }
  }
  for (const foul of fouls) {
    if (foul.flagPlayId === foul.playId && actionAwards.has(foul.playId)) continue;
    const initial = initialState(foul.playId);
    const next = followingState(foul.playId);
    if (
      !initial ||
      !next ||
      initial.down === null ||
      initial.yardsToDown === null ||
      foul.teamId === initial.possessionTeamId ||
      next.possessionTeamId !== initial.possessionTeamId ||
      next.down !== 1
    )
      continue;
    const gained = initial.yardsToGoal - next.yardsToGoal;
    const reset =
      initial.down !== 1 ||
      gained >= initial.yardsToDown ||
      (next.yardsToDown !== null && next.yardsToDown > initial.yardsToDown - gained);
    if (reset) team(initial.possessionTeamId).firstDownsPenalty++;
  }
  for (const stats of [home, away])
    stats.firstDowns = stats.firstDownsRush + stats.firstDownsPass + stats.firstDownsPenalty;
  return { team };
}

/** Accounts for the observed Game Clock timeline, including copied continuation snapshots. */
function calculatePossessionStats(input: GameRecords, chronology: GameStatChronology) {
  const totals = [input.game.homeTeamId, input.game.awayTeamId].map(teamId => ({
    teamId,
    drives: 0,
    driveStartYards: 0,
    timeOfPossession: 0,
  }));
  const credit = (teamId: TeamId, seconds: number) => {
    const total = totals.find(row => row.teamId === teamId);
    if (total) total.timeOfPossession += seconds;
  };
  const drives = new Set<number>();
  let actionTeam = input.game.homeTeamId;
  for (const [index, { play, state, continuation, linkedEnforcement, endClock }] of chronology.timeline.entries()) {
    if (!continuation && !linkedEnforcement) {
      actionTeam =
        play.playType === 'onsideKick'
          ? play.possessionTeamId === input.game.homeTeamId
            ? input.game.awayTeamId
            : input.game.homeTeamId
          : play.possessionTeamId;
    }
    credit(actionTeam, play.playDurationSeconds);
    if (play.driveNumber !== null && !drives.has(play.driveNumber)) {
      drives.add(play.driveNumber);
      const total = totals.find(row => row.teamId === play.possessionTeamId);
      if (total) {
        total.drives++;
        total.driveStartYards += 100 - state.yardsToGoal;
      }
    }
    const next = chronology.timeline[index + 1];
    if (next && play.clockRunStopAfterPlay === 'running' && !next.continuation) {
      const nextState = next.state;
      const gap = state.period === nextState.period ? endClock - nextState.clockSecondsRemaining : endClock;
      credit(next.linkedEnforcement ? actionTeam : nextState.possessionTeamId, gap);
    }
  }
  return totals;
}
