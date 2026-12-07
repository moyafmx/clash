import type { GameState, LeagueId, Play, Player, ScheduledGame } from '../football-entities.ts';
import type { GameRecords, GameStatsResult } from '../game-records.ts';
import { calculateGameStats } from '../game-stats.ts';
import { preparePersonnel } from '../personnel.ts';
import { callPlay, chooseNextPlay, playSheetTeams, timeoutCaller } from '../play-sheet.ts';
import { createRandom, gameSeed } from '../random.ts';
import type { GameStateValues } from '../rulebook/types.ts';
import { createRulebook } from '../rulebook.ts';
import { prepareGame } from './pre-game.ts';
import { GameRecorder } from './recorder.ts';
import { type ClockBetweenPlays, runBetweenPlays, runsBetweenPlays } from './runoff.ts';

export interface SimulationSettings {
  leagueId: LeagueId;
  /** Length of each regulation Period. */
  periodSeconds: number;
  /**
   * How much a fully rested WR is held out of each Formation spot, from 0 (never) to 1. GameSim's default, 0.25,
   * rotates the top receivers so the lower ones play.
   */
  receiverRestShare?: number;
  /**
   * How the Clock runs between Plays after an out-of-bounds ending or a kneel. `gameSim`, the default, stops it as
   * GameSim did, which matches the legacy Games' volume. `nfl` keeps the Rulebook's NFL Clock status: a running Clock
   * loses the normal runoff and may draw a late timeout.
   */
  clockBetweenPlays?: ClockBetweenPlays;
}

export interface SimulatedGame {
  records: GameRecords;
  stats: GameStatsResult;
}

const OVERTIME_SECONDS = 600;
/** Far above any Game's action count; reaching it means the loop stopped making progress. */
const MAX_ACTIONS = 2000;

/**
 * Simulates one Scheduled Game from the opening toss to End of Game, then calculates its stats. `seed` is the League's:
 * the Game's own draws come from it and the Scheduled Game, so a Game plays the same alone or within its Season.
 */
export function simulateGame(input: {
  scheduledGame: ScheduledGame;
  players: readonly Player[];
  seed: number;
  settings: SimulationSettings;
}): SimulatedGame {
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
  });
  const teams = playSheetTeams(personnel, ratings);
  const clock = settings.clockBetweenPlays ?? 'gameSim';
  const toss = () => (random.chance(0.5) ? 'home' : 'away');
  const recorder = new GameRecorder({
    rulebook: createRulebook({ game, firstPeriodSeconds: settings.periodSeconds, toss, overtimeToss: toss }),
    game,
    players,
    periodSeconds: {
      Q1: settings.periodSeconds,
      Q2: settings.periodSeconds,
      Q3: settings.periodSeconds,
      Q4: settings.periodSeconds,
      OT: OVERTIME_SECONDS,
    },
  });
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
      preview: (type, action) => recorder.preview(type, action.events, action.elapsedClockSeconds),
    });
    if (!recorder.allowedPlayTypes.has(call.startingPlayType))
      throw new RangeError(`The Play Sheet chose ${call.startingPlayType}, which the Rulebook does not allow`);
    const before = recorder.events.length;
    const result = recorder.play(call.startingPlayType, call.events, call.elapsedClockSeconds);
    personnel.afterPlay(call.onField);
    const caller = timeoutCaller({
      state: recorder.next,
      eligible: result.timeoutTeams ?? new Set(),
      clockRuns: runsBetweenPlays(recorder, clock),
      reachedWarning: recorder.events.slice(before).some(event => event.eventName === 'twoMinuteWarning'),
      random,
    });
    if (caller) recorder.timeout(caller);
    if (recorder.allowedPlayTypes.size > 0) runBetweenPlays(recorder, random, clock);
  }
  const records = recorder.finish();
  if (!records.isComplete) throw new RangeError(`${game.gameId} stopped before End of Game`);
  return { records, stats: calculateGameStats(records) };
}

/** In overtime, whether every overtime Game State so far, and the next, has the same Team in possession. */
function firstOvertimePossession(states: readonly GameState[], next: GameStateValues): boolean {
  if (next.period !== 'OT') return false;
  return states.filter(state => state.period === 'OT').every(state => state.possessionTeamId === next.possessionTeamId);
}
