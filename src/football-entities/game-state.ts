import type { TeamId } from './core.ts';
import { isPlayId, type PlayId } from './play.ts';
import { type GameIdentity, isInteger, isRecord, isTeamId, parseGameIdentity } from './shared.ts';

/** The Play ID of a completed Game's final Game State, which has no Play. Ordinary Play IDs stay below it. */
export const FINAL_STATE_PLAY_ID = 999;

export interface GameState extends GameIdentity {
  playId: PlayId | typeof FINAL_STATE_PLAY_ID;
  gameStateSequence: number;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
  possessionTeamId: TeamId;
  homeScore: number;
  awayScore: number;
  homeTimeouts: number;
  awayTimeouts: number;
  down: 1 | 2 | 3 | 4 | null;
  yardsToDown: number | null;
  yardsToGoal: number;
  period: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'OT';
  clockSecondsRemaining: number;
  clockRunStopStatus: 'running' | 'stopped' | 'expired';
}
function isDown(value: unknown): value is GameState['down'] {
  return value === null || value === 1 || value === 2 || value === 3 || value === 4;
}
function isPeriod(value: unknown): value is GameState['period'] {
  return value === 'Q1' || value === 'Q2' || value === 'Q3' || value === 'Q4' || value === 'OT';
}
export function parseGameState(value: unknown): GameState {
  if (
    !isRecord(value) ||
    (!isPlayId(value.playId) && value.playId !== FINAL_STATE_PLAY_ID) ||
    !isInteger(value.gameStateSequence, 1, FINAL_STATE_PLAY_ID) ||
    value.gameStateSequence !== value.playId ||
    !isTeamId(value.homeTeamId) ||
    !isTeamId(value.awayTeamId) ||
    value.homeTeamId === value.awayTeamId ||
    !isTeamId(value.possessionTeamId) ||
    (value.possessionTeamId !== value.homeTeamId && value.possessionTeamId !== value.awayTeamId) ||
    !isInteger(value.homeScore, 0) ||
    !isInteger(value.awayScore, 0) ||
    !isInteger(value.homeTimeouts, 0, value.period === 'OT' ? 2 : 3) ||
    !isInteger(value.awayTimeouts, 0, value.period === 'OT' ? 2 : 3) ||
    !isDown(value.down) ||
    !isInteger(value.yardsToGoal, 0, 100) ||
    (value.yardsToDown !== null && !isInteger(value.yardsToDown, 1, value.yardsToGoal)) ||
    (value.down === null) !== (value.yardsToDown === null) ||
    !isPeriod(value.period) ||
    !isInteger(value.clockSecondsRemaining, 0) ||
    (value.clockRunStopStatus !== 'running' &&
      value.clockRunStopStatus !== 'stopped' &&
      value.clockRunStopStatus !== 'expired')
  )
    throw new TypeError('Invalid Game State');
  if (
    value.playId === FINAL_STATE_PLAY_ID
      ? value.down !== null ||
        (value.clockSecondsRemaining === 0
          ? value.clockRunStopStatus !== 'expired'
          : value.period !== 'OT' || value.clockRunStopStatus !== 'stopped')
      : (value.clockSecondsRemaining === 0) !== (value.clockRunStopStatus === 'expired')
  )
    throw new TypeError('Invalid Game State Clock or final state');
  return {
    ...parseGameIdentity(value),
    playId: value.playId,
    gameStateSequence: value.gameStateSequence,
    homeTeamId: value.homeTeamId,
    awayTeamId: value.awayTeamId,
    possessionTeamId: value.possessionTeamId,
    homeScore: value.homeScore,
    awayScore: value.awayScore,
    homeTimeouts: value.homeTimeouts,
    awayTimeouts: value.awayTimeouts,
    down: value.down,
    yardsToDown: value.yardsToDown,
    yardsToGoal: value.yardsToGoal,
    period: value.period,
    clockSecondsRemaining: value.clockSecondsRemaining,
    clockRunStopStatus: value.clockRunStopStatus,
  };
}
