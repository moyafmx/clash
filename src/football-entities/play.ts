import type { PlayerId, TeamId } from './core.ts';
import { type GameIdentity, isInteger, isPlayerId, isRecord, isTeamId, parseGameIdentity } from './shared.ts';

export type PlayId = number & { readonly __brand: 'PlayId' };
export type PlayType =
  | 'kickoff'
  | 'pass'
  | 'rush'
  | 'punt'
  | 'fieldGoal'
  | 'extraPoint'
  | 'twoPointConversion'
  | 'onsideKick'
  | 'penalty'
  | 'interception'
  | 'fumble'
  | 'clock';
export type PlayerInvolvement = { mainPlayerId: PlayerId | null } & (
  | { relatedPlayerId: null; relatedPlayerTeamId: null }
  | { relatedPlayerId: PlayerId; relatedPlayerTeamId: TeamId }
);

export type ActionDetails = PlayerInvolvement & {
  possessionTeamId: TeamId;
};

export function parseActionDetails(value: Record<string, unknown>): ActionDetails {
  if (!isTeamId(value.possessionTeamId)) throw new TypeError('Invalid possession');
  if (value.mainPlayerId !== null && !isPlayerId(value.mainPlayerId)) throw new TypeError('Invalid Main Player');
  const common = {
    possessionTeamId: value.possessionTeamId,
    mainPlayerId: value.mainPlayerId,
  };
  if (value.relatedPlayerId === null && value.relatedPlayerTeamId === null)
    return { ...common, relatedPlayerId: null, relatedPlayerTeamId: null };
  if (
    !isPlayerId(value.relatedPlayerId) ||
    !isTeamId(value.relatedPlayerTeamId) ||
    value.mainPlayerId === value.relatedPlayerId
  )
    throw new TypeError('Invalid related Player or Team');
  return {
    ...common,
    relatedPlayerId: value.relatedPlayerId,
    relatedPlayerTeamId: value.relatedPlayerTeamId,
  };
}

export type DriveGrouping = { driveNumber: number; playOrder: number } | { driveNumber: null; playOrder: null };

export type Play = ActionDetails &
  DriveGrouping &
  GameIdentity & {
    playId: PlayId;
    yardGain: number | null;
    playType: PlayType;
    playDurationSeconds: number;
    clockRunStopAfterPlay: 'running' | 'stopped' | 'expired';
  };

export function parseDistance(value: unknown): number | null {
  if (value === null || isInteger(value, -2147483648)) return value;
  throw new TypeError('Invalid distance');
}
export function isPlayId(value: unknown): value is PlayId {
  return isInteger(value, 1, 998);
}
function isPlayType(value: unknown): value is PlayType {
  return [
    'kickoff',
    'rush',
    'pass',
    'punt',
    'extraPoint',
    'fieldGoal',
    'twoPointConversion',
    'onsideKick',
    'penalty',
    'interception',
    'fumble',
    'clock',
  ].some(type => type === value);
}
function parseDriveGrouping(value: Record<string, unknown>): DriveGrouping {
  if (value.driveNumber === null && value.playOrder === null) return { driveNumber: null, playOrder: null };
  if (isInteger(value.driveNumber, 1) && isInteger(value.playOrder, 1))
    return { driveNumber: value.driveNumber, playOrder: value.playOrder };
  throw new TypeError('Invalid Drive grouping');
}
export function parsePlay(value: unknown): Play {
  if (
    !isRecord(value) ||
    !isPlayId(value.playId) ||
    !isPlayType(value.playType) ||
    !isInteger(value.playDurationSeconds, 0) ||
    (value.clockRunStopAfterPlay !== 'running' &&
      value.clockRunStopAfterPlay !== 'stopped' &&
      value.clockRunStopAfterPlay !== 'expired')
  )
    throw new TypeError('Invalid Play');
  const grouping = parseDriveGrouping(value);
  if (
    ['kickoff', 'onsideKick'].includes(value.playType)
      ? grouping.driveNumber !== null
      : !['extraPoint', 'twoPointConversion', 'penalty', 'fumble', 'clock'].includes(value.playType) &&
        grouping.driveNumber === null
  )
    throw new TypeError('Invalid Drive grouping for Play Type');
  if (
    value.playType === 'clock' &&
    (value.mainPlayerId !== null ||
      value.relatedPlayerId !== null ||
      value.yardGain !== null ||
      value.clockRunStopAfterPlay === 'running')
  )
    throw new TypeError('Invalid Clock Play');
  return {
    ...parseGameIdentity(value),
    playId: value.playId,
    ...grouping,
    playType: value.playType,
    playDurationSeconds: value.playDurationSeconds,
    clockRunStopAfterPlay: value.clockRunStopAfterPlay,
    ...parseActionDetails(value),
    yardGain: parseDistance(value.yardGain),
  };
}
