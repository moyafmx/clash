import {
  type Event,
  FINAL_STATE_PLAY_ID,
  type GameState,
  type PlayerGameStats,
  type PlayerId,
  type TeamId,
} from './football-entities.ts';
import { checkGameRecords, type GameRecords, type GameStatsResult, type GameTimeline } from './game-records.ts';
import {
  addFirstDownCredit,
  directLongs,
  emptyFirstDownCredits,
  emptyPlayerMetrics,
  type FirstDownCredits,
  firstDownCreditKeys,
  longOfYards,
  type PlayerMetrics,
  projectSharedTeamMetrics,
  type TeamMetrics,
} from './game-stat-metrics.ts';
import { foulNames, isFoulName } from './penalties.ts';
import { calculateRankMetrics } from './rank-metrics.ts';
import { opposingTeamOf } from './rulebook/shared.ts';

const BLOCK_METRICS = new Map<string, keyof PlayerMetrics>([
  ['puntBlocked', 'puntsBlocked'],
  ['fieldGoalBlocked', 'fgBlocked'],
  ['extraPointBlocked', 'xpBlocked'],
]);

type MetricCredit = {
  metric: keyof PlayerMetrics;
  teamId: TeamId;
  playerId: PlayerId | null;
  value: number;
  action: string;
};

/** The TypeScript calculations that commands select for checking the stored Game Stats and Rank Metrics. */
export const TYPESCRIPT_CALCULATORS = {
  gameStats: calculateGameStats,
  rankMetrics: calculateRankMetrics,
};

/** Calculate Player and Team metrics from one validated, completed Game and current rosters. */
export function calculateGameStats(input: GameRecords): GameStatsResult {
  const gameTimeline = checkGameRecords({ ...input, isComplete: true });
  const { states } = gameTimeline;
  const { game } = input;
  const seasonPlayers = input.players.filter(player => player.seasonId === game.seasonId);
  if (new Set(seasonPlayers.map(player => player.playerId)).size !== seasonPlayers.length)
    throw new RangeError('Duplicate Player in Team Rosters');
  const final = states.find(state => state.playId === FINAL_STATE_PLAY_ID);
  if (!final) throw new RangeError('Completed Game requires a final Game State');
  const chronology = gameStatChronology(gameTimeline);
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
      leagueId: game.leagueId,
      seasonId: game.seasonId,
      week: game.week,
      teamId,
      opponentTeamId: opposingTeamOf(game, teamId),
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
  const sideline = new Map(input.sidelineStats.map(stats => [stats.playerId, stats]));
  checkFirstDownCredits(sideline, advancement.players);
  const players = seasonPlayers
    .filter(player => player.teamId === game.homeTeamId || player.teamId === game.awayTeamId)
    .sort((a, b) => a.playerId.localeCompare(b.playerId))
    .map(player => {
      const stats = sideline.get(player.playerId);
      const played = stats?.snaps ?? 0;
      const credits = emptyFirstDownCredits();
      if (stats) for (const key of firstDownCreditKeys) credits[key] = stats[key];
      return {
        gameId: game.gameId,
        leagueId: game.leagueId,
        seasonId: game.seasonId,
        week: game.week,
        playerId: player.playerId,
        teamId: player.teamId,
        opponentTeamId: opposingTeamOf(game, player.teamId),
        ...metrics.player(player.playerId),
        // The NFL's rule: a Player with a snap played the Game.
        gamesPlayed: played > 0 ? 1 : 0,
        snaps: played,
        ...credits,
      } satisfies PlayerGameStats;
    });
  return { players, teams };
}

const bookkeeping = new Set(['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset']);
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
  const actions = recorded.filter(event => !bookkeeping.has(event.eventName));
  let movement: Event | undefined;
  return actions.map((event, index) => {
    const previous = actions[index - 1];
    const next = actions[index + 1];
    const name = event.eventName;
    const run = name === 'run' || name === 'kneel';
    const recovery = name === 'fumbleRecovered';
    const facts = {
      event,
      previous,
      next,
      movement,
      run,
      recovery,
      sackStart: name === 'sack' || (name === 'fumble' && previous?.eventName === 'dropback'),
    };
    if (run || recovery || otherMovement.has(name)) movement = event;
    return facts;
  });
}

function offensiveMovement(actions: ReturnType<typeof recordedMovement>) {
  let yards = 0;
  let sack = false;
  const returns: { event: Event; yards: number; teammate: boolean }[] = [];
  for (const { event, previous, run, sackStart, recovery } of actions) {
    if (event.eventName === 'possessionChange' || isReturnEvent(event.eventName)) break;
    const distance = event.eventYards ?? 0;
    if (run || sackStart || event.eventName === 'passComplete') {
      yards = distance;
      sack = sackStart;
    } else if (recovery) {
      const teammate = previous?.mainPlayerId !== event.relatedPlayerId;
      if (!teammate && !returns.length) yards += distance;
      else {
        const offset = Math.max(0, Math.min(-yards, distance));
        yards += offset;
        returns.push({ event, yards: distance - offset, teammate });
      }
    }
  }
  return { yards, returns, escapedSack: sack && yards > 0 };
}

function gameStatChronology({ plays }: GameTimeline) {
  const byPlay = new Map<number, (typeof plays)[number]>(plays.map(entry => [entry.play.playId, entry]));
  const timeline = plays.map((entry, index) => {
    const { play, events } = entry;
    const previousEvents = plays[index - 1]?.events;
    const recorded = events.filter(event => event.isRecorded);
    const linkedEnforcement =
      play.playType === 'penalty' &&
      !recorded.some(event => event.eventName === 'flag') &&
      (previousEvents?.some(event => event.isRecorded && event.eventName === 'flag') ?? false);
    const actions = recordedMovement(recorded);
    return { ...entry, recorded, actions, offense: offensiveMovement(actions), linkedEnforcement };
  });
  return {
    timeline,
    byPlay,
    puntAward(index: number) {
      let touchback = false;
      for (let cursor = index; ; cursor++) {
        const current = timeline[cursor];
        touchback ||= current.recorded.some(event => event.eventName === 'touchback');
        const next = timeline[cursor + 1];
        if (!next?.continuation && !next?.linkedEnforcement) return { touchback, awarded: current.followingState };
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
  for (const [index, { play, recorded, initialState, actions, offense }] of chronology.timeline.entries()) {
    for (const event of recorded) {
      const blockMetric = BLOCK_METRICS.get(event.eventName);
      if (blockMetric) {
        if (event.relatedPlayerTeamId === null) throw new RangeError('Missing blocking Team');
        credit({
          metric: blockMetric,
          event,
          playerId: event.relatedPlayerId,
          teamId: event.relatedPlayerTeamId,
          value: 1,
        });
      } else if (event.eventName === 'extraPointKick' || event.eventName === 'extraPointGood') {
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
        const teamId = kickoff ? opposingTeamOf(input.game, event.possessionTeamId) : event.possessionTeamId;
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
        const initial = initialState;
        const attempted = initial.yardsToGoal + 10 - (event.eventYards ?? -7);
        const distance = made ? (play.yardGain ?? attempted) : attempted;
        const band =
          distance < 20
            ? '0To19'
            : distance < 30
              ? '20To29'
              : distance < 40
                ? '30To39'
                : distance < 50
                  ? '40To49'
                  : distance < 60
                    ? '50To59'
                    : '60Plus';
        credit({ metric: `fgAttempts${band}`, event, playerId: event.mainPlayerId, value: 1 });
        if (made) {
          credit({ metric: `fgMade${band}`, event, playerId: event.mainPlayerId, value: 1 });
          credit({ metric: 'fgLong', event, playerId: event.mainPlayerId, value: distance });
        }
      }
    }
    if (play.playType === 'twoPointConversion') {
      const score = recorded.find(e => e.eventName === 'twoPointConversionGood');
      if (score) {
        const pass = recorded.find(e => e.eventName === 'passComplete');
        if (pass) credit({ metric: 'passTwoPointConversions', event: pass, playerId: pass.mainPlayerId, value: 1 });
        credit({
          metric: pass ? 'receivingTwoPointConversions' : 'rushTwoPointConversions',
          event: score,
          playerId: score.mainPlayerId,
          value: 1,
        });
      }
      continue;
    }
    if (play.playType === 'extraPoint') continue;
    if (play.playType === 'fumble') {
      credits.push({
        metric: 'fumblesLost',
        teamId: play.possessionTeamId,
        playerId: play.mainPlayerId,
        value: 1,
        action: String(play.playId),
      });
    }
    for (const { event, yards, teammate } of offense.returns) {
      if (teammate) credit({ metric: 'offensiveFumbleReturns', event, playerId: event.relatedPlayerId, value: 1 });
      credit({ metric: 'offensiveFumbleReturnYards', event, playerId: event.relatedPlayerId, value: yards });
    }
    let family:
      | { kind: 'none' }
      | { kind: 'rush' }
      | { kind: 'pass'; passer: PlayerId | null }
      | ({ kind: 'return'; action: string } & ReturnMetrics) = { kind: 'none' };
    for (const { event, run, sackStart, recovery } of actions) {
      const yards = event.eventYards ?? 0;
      const name: string = event.eventName;
      if (name === 'fumble') credit({ metric: 'fumbles', event, playerId: event.mainPlayerId, value: 1 });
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
      } else if (run || (sackStart && offense.escapedSack)) {
        family = { kind: 'rush' };
        credit({ metric: 'rushAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'rushYards', event: event, playerId: event.mainPlayerId, value: offense.yards });
      } else if (event.eventName === 'passIncomplete' || event.eventName === 'interception') {
        credit({ metric: 'passAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
        if (event.eventName === 'passIncomplete')
          credit({ metric: 'targets', event: event, playerId: event.relatedPlayerId, value: 1 });
        else credit({ metric: 'interceptionsThrown', event: event, playerId: event.mainPlayerId, value: 1 });
      } else if (sackStart) {
        family = { kind: 'rush' };
        credit({ metric: 'sacked', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'sackedYards', event: event, playerId: event.mainPlayerId, value: -offense.yards });
      } else if (event.eventName === 'passComplete') {
        family = { kind: 'pass', passer: event.mainPlayerId };
        credit({ metric: 'passAttempts', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'passCompletions', event: event, playerId: event.mainPlayerId, value: 1 });
        credit({ metric: 'passYards', event: event, playerId: event.mainPlayerId, value: offense.yards });
        credit({ metric: 'targets', event: event, playerId: event.relatedPlayerId, value: 1 });
        credit({ metric: 'receptions', event: event, playerId: event.relatedPlayerId, value: 1 });
        credit({ metric: 'receivingYards', event: event, playerId: event.relatedPlayerId, value: offense.yards });
      } else if (recovery) {
        if (event.eventYards !== null) {
          if (family.kind === 'return')
            credit({
              metric: family.yards,
              event: event,
              playerId: event.relatedPlayerId,
              value: yards,
              action: family.action,
            });
        }
      } else if (event.eventName === 'touchdown') {
        if (offense.returns.length && (family.kind === 'rush' || family.kind === 'pass')) {
          credit({ metric: 'offensiveFumbleReturnTouchdowns', event, playerId: event.mainPlayerId, value: 1 });
        } else if (family.kind === 'pass') {
          if (offense.yards >= 40) {
            credit({ metric: 'passTouchdowns40Plus', event, playerId: family.passer, value: 1 });
            credit({ metric: 'receivingTouchdowns40Plus', event, playerId: event.mainPlayerId, value: 1 });
          }
          credit({ metric: 'passTouchdowns', event: event, playerId: family.passer, value: 1 });
          credit({ metric: 'receivingTouchdowns', event: event, playerId: event.mainPlayerId, value: 1 });
        } else if (family.kind === 'rush') {
          if (offense.yards >= 40)
            credit({ metric: 'rushTouchdowns40Plus', event, playerId: event.mainPlayerId, value: 1 });
          credit({ metric: 'rushTouchdowns', event: event, playerId: event.mainPlayerId, value: 1 });
        } else if (family.kind === 'return') {
          if (family.touchdowns === 'interceptionReturnTouchdowns') {
            const pass = recorded.find(e => e.eventName === 'interception');
            if (pass) credit({ metric: 'pickSixesThrown', event: pass, playerId: pass.mainPlayerId, value: 1 });
          }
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
  }
  credits.push(...calculateDefenseCredits(input, chronology));
  const fouls = getAcceptedFouls(input);
  return {
    player(playerId: PlayerId) {
      return summarize(credits.filter(c => c.playerId === playerId));
    },
    team(teamId: TeamId) {
      const teamFouls = fouls.filter(foul => foul.teamId === teamId);
      const total = summarize(credits.filter(c => c.teamId === teamId));
      return {
        ...projectSharedTeamMetrics(total),
        netPassYards: total.passYards - total.sackedYards,
        totalYards: total.passYards - total.sackedYards + total.rushYards,
        turnovers: total.interceptionsThrown + total.fumblesLost,
        penalties: teamFouls.length,
        penaltyYards: teamFouls.reduce((sum, foul) => sum + foul.yards, 0),
      };
    },
  };
}
function summarize(credits: readonly MetricCredit[]) {
  const stats = emptyPlayerMetrics();
  const longSeen = new Set<Metric>();
  const candidates = new Map<string, { metric: Metric; value: number }>();
  for (const c of credits) {
    if (directLongs.has(c.metric)) {
      stats[c.metric] = longSeen.has(c.metric) ? Math.max(stats[c.metric], c.value) : c.value;
      longSeen.add(c.metric);
      continue;
    }
    stats[c.metric] += c.value;
    const metric = longOfYards.get(c.metric);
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

/**
 * Each Player's First Downs and Fourth Down Conversions as the Team reconstruction credits them from a completed
 * Game's Plays and Events: what his Sideline Stats must hold.
 */
export function reconstructFirstDownCredits(input: GameRecords): ReadonlyMap<PlayerId, FirstDownCredits> {
  const chronology = gameStatChronology(checkGameRecords({ ...input, isComplete: true }));
  return calculateAdvancementStats(input, chronology).players;
}

/**
 * Each Player's First Downs and Fourth Down Conversions in his Sideline Stats, counted while the Game was played,
 * equal those the Team reconstruction credits him from the Plays and Events (ADR-0011).
 */
function checkFirstDownCredits(
  sideline: ReadonlyMap<PlayerId, FirstDownCredits>,
  reconstructed: ReadonlyMap<PlayerId, FirstDownCredits>,
): void {
  for (const playerId of new Set([...sideline.keys(), ...reconstructed.keys()]))
    for (const key of firstDownCreditKeys) {
      const recorded = sideline.get(playerId)?.[key] ?? 0;
      const expected = reconstructed.get(playerId)?.[key] ?? 0;
      if (recorded !== expected)
        throw new RangeError(`${playerId}'s Sideline Stats have ${recorded} ${key}; his Plays earned ${expected}`);
    }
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
  const other = (teamId: TeamId) => opposingTeamOf(input.game, teamId);
  const flagTeam = (flag: Event): TeamId => {
    if (flag.mainPlayerId !== null) return flag.possessionTeamId;
    if (flag.relatedPlayerId !== null && flag.relatedPlayerTeamId !== null) return flag.relatedPlayerTeamId;
    return isFoulName(flag.eventDetails) && foulNames[flag.eventDetails] === 'defense'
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

/** Defensive action credit follows its actual movement and ending, never the whole Play label. */
function calculateDefenseCredits(input: GameRecords, chronology: GameStatChronology): MetricCredit[] {
  const credits: MetricCredit[] = [];
  const other = (teamId: TeamId) => opposingTeamOf(input.game, teamId);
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
  for (const { play, actions, offense } of chronology.timeline) {
    if (play.playType === 'extraPoint' || play.playType === 'twoPointConversion') continue;
    for (const { event, previous, next, movement, sackStart } of actions) {
      if (sackStart && !offense.escapedSack) {
        credit({ metric: 'sacks', event, playerId: event.relatedPlayerId });
        if (event.relatedPlayerId !== null) {
          credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
          if (event.eventName === 'fumble' || next?.eventName === 'fumble')
            credit({ metric: 'tacklesSolo', event, playerId: event.relatedPlayerId });
        }
      }
      if (event.eventName === 'interception') {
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
        (event.eventName === 'tackleInbounds' || event.eventName === 'playerOutbounds') &&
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
        const tackler = previous?.eventName === 'tackleInbounds' ? previous.relatedPlayerId : null;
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
  const { byPlay } = chronology;
  const fouls = getAcceptedFouls(input);
  const actionAwards = new Set<number>();
  const playerCredits = new Map<PlayerId, FirstDownCredits>();
  for (const [index, { play, initialState: initial, actions, followingState: next }] of chronology.timeline.entries()) {
    const stats = team(play.possessionTeamId);
    if (play.playType === 'twoPointConversion') {
      stats.twoPointAttempts++;
      if (actions.some(({ event }) => event.eventName === 'twoPointConversionGood')) stats.twoPointMade++;
      continue;
    }
    if (play.playType === 'extraPoint') continue;
    if (!next) throw new RangeError('Missing following Game State');
    const nextEntry = chronology.timeline[index + 1];
    const nextPlay = nextEntry?.play;
    const changes = actions.some(({ event }) => event.eventName === 'possessionChange');
    let family: 'rush' | 'pass' | null = null;
    let credited: Event | undefined;
    let gain = 0;
    let attempt = false;
    let touchdown = false;
    for (const { event, run, sackStart, recovery } of actions) {
      if (event.eventName === 'possessionChange') break;
      if (['passIncomplete', 'interception'].includes(event.eventName)) attempt = true;
      if (event.eventName === 'passComplete') {
        family = 'pass';
        credited = event;
        attempt = true;
        gain += event.eventYards ?? 0;
      } else if (run || sackStart) {
        family = 'rush';
        credited = event;
        attempt = true;
        gain += event.eventYards ?? 0;
      } else if (recovery) {
        if (family !== null) gain += event.eventYards ?? 0;
      } else if (event.eventName === 'touchdown' && family !== null) touchdown = true;
    }
    const relatedFouls = fouls.filter(foul => foul.flagPlayId === play.playId || foul.playId === play.playId);
    const replayed = relatedFouls.some(foul => {
      const award = byPlay.get(foul.playId)?.followingState;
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
    const periodEnded =
      next.playId === FINAL_STATE_PLAY_ID ||
      next.period !== initial.period ||
      (nextPlay?.playType === 'clock' &&
        nextEntry?.events.some(event =>
          ['endOfQuarter', 'endOfHalf', 'endOfRegulation', 'endOfOvertime'].includes(event.eventName),
        ));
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
      const add = (playerId: PlayerId | null | undefined, kind: 'rush' | 'pass' | 'receiving') => {
        if (!playerId) throw new RangeError(`Play ${play.playId}: a first down without its ${kind} Player`);
        const player = playerCredits.get(playerId) ?? emptyFirstDownCredits();
        playerCredits.set(playerId, player);
        addFirstDownCredit(player, kind, initial.down);
      };
      if (family === 'pass') {
        add(credited?.mainPlayerId, 'pass');
        add(credited?.relatedPlayerId, 'receiving');
      } else add(credited?.mainPlayerId, 'rush');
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
    const entry = byPlay.get(foul.playId);
    const initial = entry?.initialState;
    const next = entry?.followingState;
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
  return { team, players: playerCredits };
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
  for (const [
    index,
    { play, initialState, continuation, linkedEnforcement, endClock },
  ] of chronology.timeline.entries()) {
    if (!continuation && !linkedEnforcement) {
      actionTeam =
        play.playType === 'onsideKick' ? opposingTeamOf(input.game, play.possessionTeamId) : play.possessionTeamId;
    }
    credit(actionTeam, play.playDurationSeconds);
    if (play.driveNumber !== null && !drives.has(play.driveNumber)) {
      drives.add(play.driveNumber);
      const total = totals.find(row => row.teamId === play.possessionTeamId);
      if (total) {
        total.drives++;
        total.driveStartYards += 100 - initialState.yardsToGoal;
      }
    }
    const next = chronology.timeline[index + 1];
    if (next && play.clockRunStopAfterPlay === 'running' && !next.continuation) {
      const nextState = next.initialState;
      const gap = initialState.period === nextState.period ? endClock - nextState.clockSecondsRemaining : endClock;
      credit(next.linkedEnforcement ? actionTeam : nextState.possessionTeamId, gap);
    }
  }
  return totals;
}
