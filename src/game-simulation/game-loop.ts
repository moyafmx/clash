import {
  type GameState,
  isOut,
  type LeagueId,
  type Play,
  type Player,
  type PlayerId,
  type PlayerInjury,
  type ScheduledGame,
  SNAP_START_EVENTS,
} from '../football-entities.ts';
import type { GameRecords, GameStatsResult } from '../game-records.ts';
import { calculateGameStats } from '../game-stats.ts';
import { preparePersonnel } from '../personnel.ts';
import { callPlay, chooseNextPlay, playSheetTeams, timeoutCaller } from '../play-sheet.ts';
import { createRandom, gameSeed } from '../random.ts';
import { REGULATION_PERIOD_SECONDS } from '../rulebook/clock.ts';
import { OVERTIME_PERIOD_SECONDS } from '../rulebook/overtime.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { createRulebook } from '../rulebook.ts';
import { prepareGame } from './pre-game.ts';
import { GameRecorder } from './recorder.ts';
import { type ClockBetweenPlays, runBetweenPlays, runsBetweenPlays } from './runoff.ts';

export interface SimulationSettings {
  leagueId: LeagueId;
  /** Length of each regulation Period; a 15:00 quarter by default. */
  periodSeconds?: number;
  /**
   * How much a fully rested WR is held out of each Formation spot, from 0 (never) to 1. The default, 0.25,
   * rotates the top receivers so the lower ones play.
   */
  receiverRestShare?: number;
  /**
   * How the Clock runs between Plays after an out-of-bounds ending. `stopWhenOutbounds`, the default, stops it,
   * which gives more snaps per Game. `nfl` keeps the Rulebook's NFL Clock status: a running Clock
   * loses the normal runoff and may draw a late timeout.
   */
  clockBetweenPlays?: ClockBetweenPlays;
}

export interface CompletedGame {
  records: GameRecords;
  stats: GameStatsResult;
  injuries: PlayerInjury[];
}

/** Far above any Game's action count; reaching it means the loop stopped making progress. */
const MAX_ACTIONS = 2000;

/**
 * Simulates one Scheduled Game from the opening toss to End of Game, then calculates its stats. `seed` is the League's:
 * the Game's own draws come from it and the Scheduled Game. `injuries` are the League's injuries so far: Players they
 * keep out in this Game's Week sit out, unless one must snap, play quarterback, or kick. Without them every Player is
 * healthy.
 */
export function simulateGame(input: {
  scheduledGame: ScheduledGame;
  players: readonly Player[];
  seed: number;
  settings: SimulationSettings;
  injuries?: readonly PlayerInjury[];
}): CompletedGame {
  const { settings } = input;
  const random = createRandom(gameSeed(input.seed, input.scheduledGame.scheduledGameId));
  const { game, rosters, players } = prepareGame(input.scheduledGame, {
    leagueId: settings.leagueId,
    players: input.players,
  });
  const { personnel, ratings } = preparePersonnel({
    homeTeamId: game.homeTeamId,
    rosters,
    receiverRestShare: settings.receiverRestShare ?? 0.25,
    out: outInWeek(input.injuries ?? [], game),
  });
  const teams = playSheetTeams(personnel, ratings);
  const clock = settings.clockBetweenPlays ?? 'stopWhenOutbounds';
  const periodSeconds = settings.periodSeconds ?? REGULATION_PERIOD_SECONDS;
  const toss = () => (random.chance(0.5) ? 'home' : 'away');
  const recorder = new GameRecorder({
    rulebook: createRulebook({ game, firstPeriodSeconds: periodSeconds, toss, overtimeToss: toss }),
    game,
    players,
    periodSeconds: {
      Q1: periodSeconds,
      Q2: periodSeconds,
      Q3: periodSeconds,
      Q4: periodSeconds,
      OT: OVERTIME_PERIOD_SECONDS,
    },
  });
  const injuries: PlayerInjury[] = [];
  for (let action = 0; recorder.allowedPlayTypes.size > 0; action++) {
    if (action === MAX_ACTIONS) throw new RangeError(`${game.gameId} did not finish in ${MAX_ACTIONS} actions`);
    const startingState = (type: Play['playType']) => recorder.startingState(type);
    const choice = chooseNextPlay({
      allowedPlayTypes: recorder.allowedPlayTypes,
      startingState,
      teams,
      firstOvertimePossession: firstOvertimePossession(recorder.states, recorder.next),
      random,
    });
    const call = callPlay({
      choice,
      startingState,
      personnel,
      random,
      preview: (type, action) => recorder.preview(type, action),
    });
    if (!recorder.allowedPlayTypes.has(call.startingPlayType))
      throw new RangeError(`The Play Sheet chose ${call.startingPlayType}, which the Rulebook does not allow`);
    const result = recorder.playAction(call.startingPlayType, call);
    // Each action played out adds a snap for its 22 Players on Field; one stopped by a foul before the snap adds none.
    if (result.events.some(event => event.eventOrder === 1 && SNAP_START_EVENTS.has(event.eventName)))
      recorder.snap(
        [call.onField.offense, call.onField.defense].flatMap(lineup => [...lineup.values()].flat().map(r => r.player)),
      );
    personnel.afterPlay(call.onField);
    if (call.injury) {
      const { playerId, teamId, injuryType, weeksOut } = call.injury;
      const recorded = result.events.find(event => event.eventName === 'injury');
      if (!recorded) throw new RangeError(`${game.gameId}: the Rulebook did not record ${playerId}'s injury`);
      personnel.injure(playerId, game.week + weeksOut);
      injuries.push({
        gameId: game.gameId,
        leagueId: game.leagueId,
        seasonId: game.seasonId,
        playId: recorded.playId,
        teamId,
        playerId,
        injuryType,
        injuryWeekStart: game.week,
        injuryWeekEnd: game.week + weeksOut,
        totalInjuryWeeks: weeksOut,
      });
    }
    const caller = timeoutCaller({
      state: recorder.next,
      eligible: result.timeoutTeams ?? new Set(),
      clockRuns: runsBetweenPlays(recorder, clock),
      reachedWarning: result.events.some(event => event.eventName === 'twoMinuteWarning'),
      random,
    });
    if (caller) recorder.timeout(caller);
    if (recorder.allowedPlayTypes.size > 0) runBetweenPlays(recorder, random, clock);
  }
  const records = recorder.finish();
  if (!records.isComplete) throw new RangeError(`${game.gameId} stopped before End of Game`);
  return { records, stats: calculateGameStats(records), injuries };
}

/** The Players of the Game's Teams out in its Week, each with the last Week he is out. */
function outInWeek(
  injuries: readonly PlayerInjury[],
  game: Pick<ScheduledGame, 'week' | 'homeTeamId' | 'awayTeamId'>,
): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const injury of injuries)
    if (isOut(injury, game.week) && (injury.teamId === game.homeTeamId || injury.teamId === game.awayTeamId))
      out.set(injury.playerId, Math.max(injury.injuryWeekEnd, out.get(injury.playerId) ?? 0));
  return out;
}

/** In overtime, whether every overtime Game State so far, and the next, has the same Team in possession. */
function firstOvertimePossession(states: readonly GameState[], next: GameStateValues): boolean {
  if (next.period !== 'OT') return false;
  return states.filter(state => state.period === 'OT').every(state => state.possessionTeamId === next.possessionTeamId);
}
