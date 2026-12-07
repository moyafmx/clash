import type { LeagueId, Player, ScheduledGame } from '../football-entities.ts';
import type { GameRecords, GameStatsResult } from '../game-records.ts';
import { calculateGameStats } from '../game-stats.ts';
import { preparePersonnel } from '../personnel.ts';
import { createRandom, gameSeed } from '../random.ts';
import { createRulebook } from '../rulebook.ts';
import { placeholderAction } from './placeholder.ts';
import { prepareGame } from './pre-game.ts';
import { GameRecorder } from './recorder.ts';
import { runBetweenPlays } from './runoff.ts';

export interface SimulationSettings {
  leagueId: LeagueId;
  /** Length of each regulation Period. */
  periodSeconds: number;
  /**
   * How much a fully rested WR is held out of each Formation spot, from 0 (never) to 1. GameSim's default, 0.25,
   * rotates the top receivers so the lower ones play.
   */
  receiverRestShare?: number;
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
  const { personnel } = preparePersonnel({
    homeTeamId: game.homeTeamId,
    rosters,
    receiverRestShare: settings.receiverRestShare ?? 0.25,
  });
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
    const planned = placeholderAction({
      allowedPlayTypes: recorder.allowedPlayTypes,
      startingState: type => recorder.startingState(type),
      personnel,
      random,
    });
    recorder.play(planned.startingPlayType, planned.events, planned.elapsedClockSeconds);
    personnel.afterPlay(planned.onField);
    if (recorder.allowedPlayTypes.size > 0) runBetweenPlays(recorder, random);
  }
  const records = recorder.finish();
  if (!records.isComplete) throw new RangeError(`${game.gameId} stopped before End of Game`);
  return { records, stats: calculateGameStats(records) };
}
