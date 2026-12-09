import { type InjuryType, isInjuryType } from '../injuries.ts';
import type { PlayerId, TeamId, Week } from './core.ts';
import { isPlayId, type PlayId } from './play.ts';
import { type GameIdentity, isInteger, isPlayerId, isRecord, isTeamId, isWeek, parseGameIdentity } from './shared.ts';

/**
 * A Player Injury: a Player hurt during a Play, out in the Weeks after his Game's Week through `injuryWeekEnd`, which
 * may pass the last Week. He can play again in the Week after `injuryWeekEnd`.
 */
export type PlayerInjury = GameIdentity & {
  playId: PlayId;
  teamId: TeamId;
  playerId: PlayerId;
  injuryType: InjuryType;
  injuryWeekStart: Week;
  injuryWeekEnd: number;
  totalInjuryWeeks: number;
};

export function parsePlayerInjury(value: unknown): PlayerInjury {
  if (!isRecord(value)) throw new TypeError('Invalid Player injury');
  const { playId, teamId, playerId, injuryType, injuryWeekStart, injuryWeekEnd, totalInjuryWeeks } = value;
  if (
    !isPlayId(playId) ||
    !isTeamId(teamId) ||
    !isPlayerId(playerId) ||
    !isInjuryType(injuryType) ||
    !isWeek(injuryWeekStart) ||
    !isInteger(totalInjuryWeeks, 0) ||
    injuryWeekEnd !== injuryWeekStart + totalInjuryWeeks
  )
    throw new TypeError('Invalid Player injury');
  return {
    ...parseGameIdentity(value),
    playId,
    teamId,
    playerId,
    injuryType,
    injuryWeekStart,
    injuryWeekEnd,
    totalInjuryWeeks,
  };
}

/** Whether the injury keeps its Player out in `week`. */
export function isOut(injury: PlayerInjury, week: Week): boolean {
  return injury.injuryWeekStart < week && week <= injury.injuryWeekEnd;
}
