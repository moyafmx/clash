import { penaltyEventNames } from './event-interpretation.ts';
import { type PlayerMetrics, parsePlayerMetrics, parseTeamMetrics, type TeamMetrics } from './game-stat-metrics.ts';
import type { EnforcementSpot, FoulName } from './penalties.ts';
import { foulNames, isEnforcementSpot, isFoulName } from './penalties.ts';
import type { PlayOutcome, PlaySituation } from './play-types.ts';
import { checkActionDetails, checkPenaltyGroups, checkPlayType, isContinuationFumble } from './play-types.ts';

export { checkActionDetails } from './play-types.ts';

export type TeamId = string & { readonly __brand: 'TeamId' };
export type TeamCode = string & { readonly __brand: 'TeamCode' };
export type GameId = string & { readonly __brand: 'GameId' };
export type LeagueId = string & { readonly __brand: 'LeagueId' };
export type ScheduledGameId = string & { readonly __brand: 'ScheduledGameId' };
export type SeasonId = string & { readonly __brand: 'SeasonId' };
export type Week = number & { readonly __brand: 'Week' };
export type PlayerId = string & { readonly __brand: 'PlayerId' };
export type BaseRating = number & { readonly __brand: 'BaseRating' };
export type PlayerAge = number & { readonly __brand: 'PlayerAge' };

export interface Team {
  teamId: TeamId;
  teamCode: TeamCode;
  teamName: string;
  region: string;
}
export interface ScheduledGame {
  scheduledGameId: ScheduledGameId;
  seasonId: SeasonId;
  week: Week;
  homeTeamId: TeamId;
  awayTeamId: TeamId;
}
export interface Game extends ScheduledGame {
  gameId: GameId;
  leagueId: LeagueId;
}
type GameIdentity = Pick<Game, 'gameId' | 'leagueId' | 'seasonId'>;

export type PlayerPosition =
  | { position: 'QB'; detailedPosition: 'QB'; playerUnit: 'offense' }
  | { position: 'RB'; detailedPosition: 'RB'; playerUnit: 'offense' }
  | { position: 'WR'; detailedPosition: 'WR'; playerUnit: 'offense' }
  | { position: 'TE'; detailedPosition: 'TE'; playerUnit: 'offense' }
  | { position: 'OL'; detailedPosition: 'LT' | 'LG' | 'C' | 'RG' | 'RT'; playerUnit: 'offense' }
  | { position: 'OL'; detailedPosition: 'LS'; playerUnit: 'kicking' }
  | { position: 'DL'; detailedPosition: 'DE' | 'DT' | 'NT'; playerUnit: 'defense' }
  | { position: 'DP'; detailedPosition: 'LB' | 'CB' | 'FS' | 'SS'; playerUnit: 'defense' }
  | { position: 'K'; detailedPosition: 'K' | 'P'; playerUnit: 'kicking' };

export interface BaseRatings {
  hgt: BaseRating;
  stre: BaseRating;
  spd: BaseRating;
  endu: BaseRating;
  thv: BaseRating;
  thp: BaseRating;
  tha: BaseRating;
  bsc: BaseRating;
  elu: BaseRating;
  rtr: BaseRating;
  hnd: BaseRating;
  rbk: BaseRating;
  pbk: BaseRating;
  pcv: BaseRating;
  tck: BaseRating;
  prs: BaseRating;
  rns: BaseRating;
  kpw: BaseRating;
  kac: BaseRating;
  ppw: BaseRating;
  pac: BaseRating;
}
export interface PlayerFields {
  playerId: PlayerId;
  seasonId: SeasonId;
  playerName: string;
  teamId: TeamId;
  age: PlayerAge;
  injuryStatus: 'healthy' | 'injured';
  baseRatings: BaseRatings;
}
export type Player = PlayerFields & PlayerPosition;

export const ratingKeys: readonly (keyof BaseRatings)[] = Object.freeze([
  'hgt',
  'stre',
  'spd',
  'endu',
  'thv',
  'thp',
  'tha',
  'bsc',
  'elu',
  'rtr',
  'hnd',
  'rbk',
  'pbk',
  'pcv',
  'tck',
  'prs',
  'rns',
  'kpw',
  'kac',
  'ppw',
  'pac',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isTeamId(value: unknown): value is TeamId {
  return typeof value === 'string' && value.length >= 2 && value.length <= 3 && /^[A-Z]{2,3}$/.test(value);
}
function isTeamCode(value: unknown): value is TeamCode {
  return typeof value === 'string' && value.length === 4 && /^tm(0[1-9]|[12][0-9]|3[0-2])$/.test(value);
}
function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && value.length === 6 && /^gm[0-9]{4}$/.test(value) && value !== 'gm0000';
}
function isSeasonId(value: unknown): value is SeasonId {
  return typeof value === 'string' && value.length <= 20 && /^[A-Z0-9][A-Z0-9-]*$/.test(value);
}
function isLeagueId(value: unknown): value is LeagueId {
  return isSeasonId(value);
}
function isScheduledGameId(value: unknown): value is ScheduledGameId {
  return isGameId(value);
}
function parseGameIdentity(value: Record<string, unknown>): GameIdentity {
  if (!isGameId(value.gameId) || !isLeagueId(value.leagueId) || !isSeasonId(value.seasonId))
    throw new TypeError('Invalid Game identity');
  return { gameId: value.gameId, leagueId: value.leagueId, seasonId: value.seasonId };
}
function sameGame(a: GameIdentity, b: GameIdentity): boolean {
  return a.gameId === b.gameId && a.leagueId === b.leagueId && a.seasonId === b.seasonId;
}
function isWeek(value: unknown): value is Week {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 18;
}
function isPlayerId(value: unknown): value is PlayerId {
  return typeof value === 'string' && value.length === 6 && /^pl[1-9][0-9]{3}$/.test(value);
}
function isAge(value: unknown): value is PlayerAge {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}
function isRating(value: unknown): value is BaseRating {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}
function isRatings(value: unknown): value is BaseRatings {
  return isRecord(value) && ratingKeys.every(key => isRating(value[key]));
}
function isPosition(value: Record<string, unknown>): value is Record<string, unknown> & PlayerPosition {
  const { position, detailedPosition: detail, playerUnit: unit } = value;
  return (
    (unit === 'offense' && position === detail && ['QB', 'RB', 'WR', 'TE'].some(item => item === position)) ||
    (unit === 'offense' && position === 'OL' && ['LT', 'LG', 'C', 'RG', 'RT'].some(item => item === detail)) ||
    (unit === 'kicking' && position === 'OL' && detail === 'LS') ||
    (unit === 'defense' && position === 'DL' && ['DE', 'DT', 'NT'].some(item => item === detail)) ||
    (unit === 'defense' && position === 'DP' && ['LB', 'CB', 'FS', 'SS'].some(item => item === detail)) ||
    (unit === 'kicking' && position === 'K' && (detail === 'K' || detail === 'P'))
  );
}

export function parseTeam(value: unknown): Team {
  if (
    !isRecord(value) ||
    !isTeamId(value.teamId) ||
    !isTeamCode(value.teamCode) ||
    typeof value.teamName !== 'string' ||
    typeof value.region !== 'string'
  )
    throw new TypeError('Invalid Team');
  const teamName = value.teamName.trim();
  const region = value.region.trim();
  if (!teamName || !region) throw new TypeError('Invalid Team');
  return { teamId: value.teamId, teamCode: value.teamCode, teamName, region };
}
export function parseScheduledGame(value: unknown): ScheduledGame {
  if (
    !isRecord(value) ||
    !isScheduledGameId(value.scheduledGameId) ||
    !isSeasonId(value.seasonId) ||
    !isWeek(value.week) ||
    !isTeamId(value.homeTeamId) ||
    !isTeamId(value.awayTeamId) ||
    value.homeTeamId === value.awayTeamId
  )
    throw new TypeError('Invalid Scheduled Game');
  return {
    scheduledGameId: value.scheduledGameId,
    seasonId: value.seasonId,
    week: value.week,
    homeTeamId: value.homeTeamId,
    awayTeamId: value.awayTeamId,
  };
}
export function parseGame(value: unknown): Game {
  if (!isRecord(value)) throw new TypeError('Invalid Game');
  return { ...parseGameIdentity(value), ...parseScheduledGame(value) };
}
/** Rejects a schedule in which a Team plays more than one Game in the same Week of a Season. */
export function checkOneGamePerTeamPerWeek(games: readonly ScheduledGame[]): void {
  const seen = new Map<string, ScheduledGameId>();
  for (const game of games)
    for (const teamId of [game.homeTeamId, game.awayTeamId]) {
      const key = JSON.stringify([game.seasonId, game.week, teamId]);
      const other = seen.get(key);
      if (other)
        throw new RangeError(
          `Team ${teamId} plays both ${other} and ${game.scheduledGameId} in Season ${game.seasonId}, Week ${game.week}`,
        );
      seen.set(key, game.scheduledGameId);
    }
}
export function parsePlayer(value: unknown): Player {
  if (
    !isRecord(value) ||
    !isPlayerId(value.playerId) ||
    !isSeasonId(value.seasonId) ||
    typeof value.playerName !== 'string' ||
    !/\S/u.test(value.playerName) ||
    [...value.playerName].length > 60 ||
    !isTeamId(value.teamId) ||
    !isAge(value.age) ||
    (value.injuryStatus !== 'healthy' && value.injuryStatus !== 'injured') ||
    !isRatings(value.baseRatings) ||
    !isPosition(value)
  )
    throw new TypeError('Invalid Player');
  const position: Record<string, unknown> = {
    position: value.position,
    detailedPosition: value.detailedPosition,
    playerUnit: value.playerUnit,
  };
  if (!isPosition(position)) throw new TypeError('Invalid Player position');
  const r = value.baseRatings;
  const baseRatings: BaseRatings = {
    hgt: r.hgt,
    stre: r.stre,
    spd: r.spd,
    endu: r.endu,
    thv: r.thv,
    thp: r.thp,
    tha: r.tha,
    bsc: r.bsc,
    elu: r.elu,
    rtr: r.rtr,
    hnd: r.hnd,
    rbk: r.rbk,
    pbk: r.pbk,
    pcv: r.pcv,
    tck: r.tck,
    prs: r.prs,
    rns: r.rns,
    kpw: r.kpw,
    kac: r.kac,
    ppw: r.ppw,
    pac: r.pac,
  };
  return {
    ...position,
    playerId: value.playerId,
    seasonId: value.seasonId,
    playerName: value.playerName,
    teamId: value.teamId,
    age: value.age,
    injuryStatus: value.injuryStatus,
    baseRatings,
  };
}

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

function parseActionDetails(value: Record<string, unknown>): ActionDetails {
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

function isInteger(value: unknown, min: number, max = 2147483647): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
function parseDistance(value: unknown): number | null {
  if (value === null || isInteger(value, -2147483648)) return value;
  throw new TypeError('Invalid distance');
}
function isPlayId(value: unknown): value is PlayId {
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

/** Facts supplied by the Game State boundary and the Rulebook, without generating either here. */
export interface PlayContext {
  initialState: Pick<
    GameState,
    | 'gameId'
    | 'playId'
    | 'gameStateSequence'
    | 'possessionTeamId'
    | 'clockSecondsRemaining'
    | 'clockRunStopStatus'
    | 'period'
  > &
    Partial<Pick<GameState, 'homeScore' | 'awayScore' | 'homeTeamId' | 'down'>>;
  possessionTeamIdAfterPlay: TeamId;
  touchdownTeamId: TeamId | null;
  mayOmitRegulationTry?: true;
}

export interface PlayTiming<State extends PlayContext['initialState']> {
  readonly play: Play;
  readonly initialState: State;
  readonly continuation: boolean;
  readonly startClock: number;
  readonly endClock: number;
}

/** Each Play's Events in their given order, grouped once. */
function eventLookup(events: readonly Event[]) {
  const groups = new Map<string, Event[]>();
  for (const event of events) {
    const id = `${event.gameId}:${event.playId}`;
    const group = groups.get(id);
    if (group) group.push(event);
    else groups.set(id, [event]);
  }
  return (gameId: GameId, playId: number): readonly Event[] => groups.get(`${gameId}:${playId}`) ?? [];
}

export function checkPlays<State extends PlayContext['initialState']>({
  plays,
  contexts,
  events = [],
}: {
  plays: readonly Play[];
  contexts: readonly (PlayContext & { initialState: State })[];
  events?: readonly Event[];
}): readonly PlayTiming<State>[] {
  const key = (gameId: GameId, playId: number) => `${gameId}:${playId}`;
  const eventsOf = eventLookup(events);
  const byPlay = new Map<string, PlayContext & { initialState: State }>();
  for (const context of contexts) {
    const state = context.initialState;
    if (state.playId === 999) continue;
    const id = key(state.gameId, state.playId);
    if (byPlay.has(id)) throw new RangeError(`Duplicate Initial Game State: ${id}`);
    byPlay.set(id, context);
  }
  const previous = new Map<GameId, { play: Play; context: PlayContext; endClock: number }>();
  const drives = new Map<GameId, { number: number; order: number; team: TeamId; closed: boolean }>();
  const timings: PlayTiming<State>[] = [];
  for (const play of [...plays].sort((a, b) => a.playId - b.playId)) {
    const context = byPlay.get(key(play.gameId, play.playId));
    if (!context) throw new RangeError('Missing matching Initial Game State');
    const state = context.initialState;
    const prior = previous.get(play.gameId);
    const continuation = isContinuationFumble({
      play,
      events: eventsOf(play.gameId, play.playId),
      previousPlay: prior?.play,
      previousEvents: eventsOf(play.gameId, play.playId - 1),
    });
    const copied =
      continuation &&
      prior !== undefined &&
      state.possessionTeamId === prior.context.initialState.possessionTeamId &&
      state.period === prior.context.initialState.period &&
      state.clockSecondsRemaining === prior.context.initialState.clockSecondsRemaining &&
      state.clockRunStopStatus === prior.context.initialState.clockRunStopStatus;
    const startClock = copied ? prior.endClock : state.clockSecondsRemaining;
    const endClock = startClock - play.playDurationSeconds;
    if (!copied && play.possessionTeamId !== state.possessionTeamId)
      throw new RangeError('Play possession disagrees with Initial Game State');
    if (state.gameStateSequence !== play.playId) throw new RangeError('Game State sequence must match Play number');
    const playEvents = eventsOf(play.gameId, play.playId);
    const cancelledConversion =
      play.playType === 'penalty' &&
      startClock === 0 &&
      state.down === null &&
      prior?.play.clockRunStopAfterPlay === 'expired' &&
      playEvents.some(
        event =>
          event.eventName === 'penaltiesOffset' ||
          (event.eventName === 'penaltyAccepted' &&
            (event.eventDetails === 'scrimmage' || event.eventDetails === 'spotFoul')),
      ) &&
      playEvents.every(event => penaltyEventNames.has(event.eventName) || !event.isRecorded) &&
      (playEvents.every(event => penaltyEventNames.has(event.eventName)) ||
        playEvents.some(
          event =>
            event.eventName === 'extraPointKick' ||
            event.eventName === 'twoPointConversionGood' ||
            event.eventName === 'twoPointConversionFailed',
        ));
    const conversion = play.playType === 'extraPoint' || play.playType === 'twoPointConversion' || cancelledConversion;
    // Enforcement between a score and its free kick (NFLRB 14-2-3, 11-3-3) has no Drive and, like the free kick, the
    // receiving Team's possession.
    const freeKickEnforcement =
      play.playType === 'penalty' &&
      play.driveNumber === null &&
      prior !== undefined &&
      (prior.play.playType === 'extraPoint' ||
        prior.play.playType === 'twoPointConversion' ||
        eventsOf(play.gameId, prior.play.playId).some(
          e => e.isRecorded && (e.eventName === 'fieldGoalGood' || e.eventName === 'safety'),
        ));
    if (
      !isInteger(startClock, conversion || play.playType === 'clock' ? 0 : 1) ||
      play.playDurationSeconds > startClock ||
      (play.playDurationSeconds === startClock) !== (play.clockRunStopAfterPlay === 'expired')
    )
      throw new RangeError('Play duration and Clock status disagree with Initial Game State Clock');
    if (play.playId !== (prior ? prior.play.playId + 1 : 1))
      throw new RangeError('Play numbers must be consecutive from 1');
    if (conversion && (!prior?.context.touchdownTeamId || prior.context.touchdownTeamId !== state.possessionTeamId))
      throw new RangeError("A conversion must follow its Team's touchdown");
    const omittedFinalTry =
      play.playType === 'clock' &&
      eventsOf(play.gameId, play.playId).some(event => event.eventName === 'endOfGame') &&
      (state.period === 'OT' || context.mayOmitRegulationTry === true);
    if (
      prior?.context.touchdownTeamId &&
      prior.play.clockRunStopAfterPlay === 'expired' &&
      !conversion &&
      !omittedFinalTry
    )
      throw new RangeError('Continued play after an expiring touchdown requires a conversion');
    if (conversion) {
      if (
        play.playDurationSeconds !== 0 ||
        state.clockRunStopStatus !== (state.clockSecondsRemaining === 0 ? 'expired' : 'stopped') ||
        play.clockRunStopAfterPlay !== state.clockRunStopStatus
      )
        throw new RangeError('Conversion must preserve its stopped or expired Clock without consuming time');
      if (
        !prior ||
        state.period !== prior.context.initialState.period ||
        state.clockSecondsRemaining !== prior.endClock
      )
        throw new RangeError('Conversion must follow the touchdown in the same Period at its ending Clock');
    }
    const transition =
      (play.playType === 'clock' && play.driveNumber === null) ||
      play.playType === 'kickoff' ||
      play.playType === 'onsideKick' ||
      continuation ||
      // Enforcement after a turnover or a free kick, or before a free kick, belongs to no Drive (ADR-0004).
      freeKickEnforcement ||
      (play.playType === 'penalty' &&
        play.driveNumber === null &&
        prior !== undefined &&
        (prior.context.possessionTeamIdAfterPlay !== prior.play.possessionTeamId ||
          prior.play.playType === 'kickoff' ||
          prior.play.playType === 'onsideKick') &&
        play.possessionTeamId === prior.context.possessionTeamIdAfterPlay) ||
      (conversion && (prior?.play.driveNumber === null || prior?.play.possessionTeamId !== state.possessionTeamId));
    const drive = drives.get(play.gameId);
    if (transition) {
      if (play.driveNumber !== null || play.playOrder !== null)
        throw new RangeError('Transition Play belongs to no Drive');
      if (drive) drive.closed = true;
    } else {
      const newDrive =
        !drive ||
        drive.closed ||
        (!conversion && prior?.context.possessionTeamIdAfterPlay !== prior?.play.possessionTeamId);
      const number = newDrive ? (drive?.number ?? 0) + 1 : drive.number;
      const order = newDrive ? 1 : drive.order + 1;
      if (
        play.driveNumber !== number ||
        play.playOrder !== order ||
        (!newDrive && drive.team !== play.possessionTeamId)
      )
        throw new RangeError('Invalid drive number, Play order, or possession');
      drives.set(play.gameId, { number, order, team: play.possessionTeamId, closed: false });
    }
    const halftimeSetup =
      play.playType === 'clock' &&
      state.period === 'Q3' &&
      prior?.context.initialState.period === 'Q2' &&
      prior.play.playType === 'clock' &&
      eventsOf(play.gameId, prior.play.playId).some(event => event.eventName === 'halftime');
    if (
      prior &&
      !halftimeSetup &&
      !['kickoff', 'onsideKick'].includes(play.playType) &&
      !freeKickEnforcement &&
      play.possessionTeamId !== (conversion ? prior.context.touchdownTeamId : prior.context.possessionTeamIdAfterPlay)
    )
      throw new RangeError('Play possession disagrees with previous outcome');
    // Enforcement after a touchdown comes before its conversion (NFLRB 14-2-3), which still follows that touchdown.
    const carried =
      ((play.playType === 'penalty' && !cancelledConversion) ||
        (play.playType === 'clock' &&
          eventsOf(play.gameId, play.playId).some(
            e => e.eventName === 'twoMinuteWarning' || e.eventName === 'timeout',
          ))) &&
      context.touchdownTeamId === null &&
      prior?.context.touchdownTeamId
        ? { ...context, touchdownTeamId: prior.context.touchdownTeamId }
        : context;
    previous.set(play.gameId, { play, context: carried, endClock });
    timings.push({ play, initialState: state, continuation, startClock, endClock });
  }
  const playKeys = new Set(plays.map(play => key(play.gameId, play.playId)));
  for (const id of byPlay.keys())
    if (!playKeys.has(id)) throw new RangeError(`Missing Play reference for Initial Game State: ${id}`);
  return timings;
}

export interface GameState extends GameIdentity {
  playId: PlayId | 999;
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
    (!isPlayId(value.playId) && value.playId !== 999) ||
    !isInteger(value.gameStateSequence, 1, 999) ||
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
    value.playId === 999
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

export interface GameStateRecords {
  game: Game;
  plays: readonly Play[];
  states: readonly GameState[];
  /** null explicitly means the caller has no Rulebook Period lengths; other checks still run. */
  periodSeconds: Readonly<Record<GameState['period'], number>> | null;
  isComplete: boolean;
  kickoffReceivingTeamIds?: ReadonlyMap<number, TeamId>;
  finalSituation?: Pick<GameState, 'possessionTeamId' | 'yardsToGoal'>;
  events?: readonly Event[];
}

/** Context facts are supplied by callers; this function does not simulate a Game or run the Rulebook. */
export function checkGameStates({
  game,
  plays,
  states,
  periodSeconds,
  isComplete,
  kickoffReceivingTeamIds = new Map(),
  finalSituation,
  events = [],
}: GameStateRecords): void {
  const eventsOf = eventLookup(events);
  const byPlay = new Map<number, Play>();
  for (const play of plays) {
    if (!sameGame(play, game)) throw new RangeError('Play belongs to another Game');
    if (byPlay.has(play.playId)) throw new RangeError('Duplicate Play');
    byPlay.set(play.playId, play);
  }
  const ordered = [...states].sort((a, b) => a.playId - b.playId);
  const overtimeIndex = ordered.findIndex(state => state.period === 'OT');
  if (overtimeIndex !== -1 && ordered.slice(overtimeIndex).some(state => state.period !== 'OT'))
    throw new RangeError('Game has at most one OT Period and cannot leave OT');
  const seen = new Set<number>();
  for (const state of states) {
    if (!sameGame(state, game)) throw new RangeError('Game State belongs to another Game');
    if (state.period === 'OT' && (state.homeTimeouts > 2 || state.awayTimeouts > 2))
      throw new RangeError('Overtime allows at most two timeouts per Team');
    if (seen.has(state.playId)) throw new RangeError('Duplicate Game State');
    seen.add(state.playId);
    if (state.homeTeamId !== game.homeTeamId || state.awayTeamId !== game.awayTeamId)
      throw new RangeError('Game State Teams disagree with Game');
    if (periodSeconds !== null) {
      const limit = periodSeconds[state.period];
      if (!isInteger(limit, 1)) throw new RangeError('Invalid supplied Period length');
      if (state.clockSecondsRemaining > limit) throw new RangeError('Game State Clock exceeds Period length');
    }
    if (state.playId === 999) {
      if (!isComplete) throw new RangeError('Incomplete Game has a final state');
      if (
        finalSituation &&
        (state.possessionTeamId !== finalSituation.possessionTeamId || state.yardsToGoal !== finalSituation.yardsToGoal)
      )
        throw new RangeError('Game State does not retain final situation');
      continue;
    }
    const play = byPlay.get(state.playId);
    if (!play) throw new RangeError('Game State has no matching Play');
    const previousPlay = byPlay.get(play.playId - 1);
    const previousState = states.find(s => s.playId === play.playId - 1 && s.gameId === play.gameId);
    const continuation = isContinuationFumble({
      play,
      events: eventsOf(play.gameId, play.playId),
      previousPlay,
      previousEvents: eventsOf(play.gameId, play.playId - 1),
    });
    const copiedFields: readonly (keyof GameState)[] = [
      'homeTeamId',
      'awayTeamId',
      'possessionTeamId',
      'homeScore',
      'awayScore',
      'homeTimeouts',
      'awayTimeouts',
      'down',
      'yardsToDown',
      'yardsToGoal',
      'period',
      'clockSecondsRemaining',
      'clockRunStopStatus',
    ];
    const copied =
      continuation && previousState !== undefined && copiedFields.every(field => state[field] === previousState[field]);
    if (continuation && !copied) throw new RangeError('Continuation Fumble requires a copied Initial Game State');
    if (!copied && play.possessionTeamId !== state.possessionTeamId)
      throw new RangeError('Play possession disagrees with Initial Game State');
    if (
      ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].some(type => type === play.playType) &&
      state.down !== null
    )
      throw new RangeError('Kickoff and conversion states must have null down and distance');
    if (play.playType === 'kickoff' && state.possessionTeamId !== kickoffReceivingTeamIds.get(play.playId))
      throw new RangeError('Kickoff state must assign possession to the supplied receiving Team');
  }
  for (const play of plays) if (!seen.has(play.playId)) throw new RangeError('Play has no Initial Game State');
  if (isComplete && !seen.has(999)) throw new RangeError('Completed Game requires one final Game State');
}

export type EventId = number & { readonly __brand: 'EventId' };
export type ActionEventName = string & { readonly __brand: 'ActionEventName' };
export type EventName =
  | ActionEventName
  | 'kickFirstTouch'
  | 'timeout'
  | 'flag'
  | 'penaltyAccepted'
  | 'penaltyDeclined'
  | 'penaltiesOffset';
type EventIdentity = GameIdentity & {
  playId: PlayId;
  eventId: EventId;
  eventOrder: number;
  isPlayStart: boolean;
  isPlayEnd: boolean;
};
type NoEventPlayers = { mainPlayerId: null; relatedPlayerId: null; relatedPlayerTeamId: null };
export type Event = ActionDetails &
  EventIdentity &
  (
    | { eventName: ActionEventName; eventDetails: null; isRecorded: boolean; eventYards: number | null }
    | (NoEventPlayers & {
        eventName: 'kickFirstTouch';
        eventDetails: 'landingZone' | null;
        isRecorded: true;
        eventYards: null;
        isPlayStart: false;
        isPlayEnd: false;
      })
    | (NoEventPlayers & {
        eventName: 'timeout';
        eventDetails: 'possessionTeam' | 'opponent';
        isRecorded: true;
        eventYards: null;
      })
    | { eventName: 'flag'; eventDetails: FoulName; isRecorded: true; eventYards: number | null }
    | (NoEventPlayers & {
        eventName: 'penaltyAccepted';
        eventDetails: EnforcementSpot;
        isRecorded: true;
        eventYards: number;
      })
    | (NoEventPlayers & {
        eventName: 'penaltyDeclined' | 'penaltiesOffset';
        eventDetails: null;
        isRecorded: true;
        eventYards: null;
      })
  );
function isEventId(value: unknown): value is EventId {
  return isInteger(value, 1);
}
function isActionEventName(value: unknown): value is ActionEventName {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 60 &&
    /^[a-z][A-Za-z0-9]*$/.test(value) &&
    !['timeout', 'kickFirstTouch', 'flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset'].includes(value)
  );
}
export function parseEvent(value: unknown): Event {
  if (
    !isRecord(value) ||
    !isPlayId(value.playId) ||
    !isEventId(value.eventId) ||
    !isInteger(value.eventOrder, 1) ||
    typeof value.isPlayStart !== 'boolean' ||
    typeof value.isPlayEnd !== 'boolean' ||
    typeof value.isRecorded !== 'boolean' ||
    (value.eventDetails !== null && typeof value.eventDetails !== 'string') ||
    typeof value.eventName !== 'string'
  )
    throw new TypeError('Invalid Event');
  const eventName = value.eventName.trim();
  const players = parseActionDetails(value);
  const eventYards = parseDistance(value.eventYards);
  const common = {
    ...parseGameIdentity(value),
    playId: value.playId,
    eventId: value.eventId,
    eventOrder: value.eventOrder,
    isPlayStart: value.isPlayStart,
    isPlayEnd: value.isPlayEnd,
    ...players,
  };
  if (eventName === 'kickFirstTouch') {
    if (
      (value.eventDetails !== 'landingZone' && value.eventDetails !== null) ||
      eventYards !== null ||
      !value.isRecorded ||
      value.isPlayStart ||
      value.isPlayEnd ||
      players.mainPlayerId !== null ||
      players.relatedPlayerId !== null
    )
      throw new TypeError('Invalid kickFirstTouch');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName,
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards: null,
      isPlayStart: false,
      isPlayEnd: false,
    };
  }
  if (eventName === 'flag') {
    if (!isFoulName(value.eventDetails) || !value.isRecorded) throw new TypeError('Invalid flag');
    if (foulNames[value.eventDetails] === 'player') {
      if (
        (players.mainPlayerId === null) === (players.relatedPlayerId === null) ||
        (players.relatedPlayerId !== null && players.relatedPlayerTeamId === players.possessionTeamId)
      )
        throw new TypeError('Player foul requires exactly one fouler on the appropriate Team');
    } else if (players.mainPlayerId !== null || players.relatedPlayerId !== null) {
      throw new TypeError('Team foul cannot name a Player');
    }
    return { ...common, eventName: 'flag', eventDetails: value.eventDetails, isRecorded: true, eventYards };
  }
  if (eventName === 'penaltyAccepted') {
    if (
      !isEnforcementSpot(value.eventDetails) ||
      eventYards === null ||
      !value.isRecorded ||
      players.mainPlayerId !== null ||
      players.relatedPlayerId !== null
    )
      throw new TypeError('Invalid accepted penalty');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName: 'penaltyAccepted',
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards,
    };
  }
  if (eventName === 'timeout') {
    if (
      (value.eventDetails !== 'possessionTeam' && value.eventDetails !== 'opponent') ||
      !value.isRecorded ||
      eventYards !== null ||
      players.mainPlayerId !== null ||
      players.relatedPlayerId !== null
    )
      throw new TypeError('Invalid Timeout');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName,
      eventDetails: value.eventDetails,
      isRecorded: true,
      eventYards: null,
    };
  }
  if (value.eventDetails !== null) throw new TypeError('Event Details is not allowed on this Event');
  if (eventName === 'penaltyDeclined' || eventName === 'penaltiesOffset') {
    if (!value.isRecorded || eventYards !== null || players.mainPlayerId !== null || players.relatedPlayerId !== null)
      throw new TypeError('Invalid penalty outcome');
    return {
      ...common,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventName,
      eventDetails: null,
      isRecorded: true,
      eventYards: null,
    };
  }
  if (!isActionEventName(eventName)) throw new TypeError('Invalid Event Name');
  return { ...common, eventName, eventDetails: null, isRecorded: value.isRecorded, eventYards };
}

/** Validates a complete Play/Event batch, including Plays whose Events have not been supplied. */
export function checkEvents({
  plays,
  events,
  games,
  players,
  situations = [],
}: {
  plays: readonly Play[];
  events: readonly Event[];
  games: readonly Game[];
  players: readonly Player[];
  situations?: readonly PlaySituation[];
}): PlayOutcome[] {
  const outcomes: PlayOutcome[] = [];
  for (const situation of situations) {
    if (
      !isInteger(situation.initialYardsToGoal, 0, 100) ||
      (situation.endingYardsToGoal !== undefined && !isInteger(situation.endingYardsToGoal, 0, 100)) ||
      (situation.fieldGoalDistance !== undefined && !isInteger(situation.fieldGoalDistance, 1))
    )
      throw new RangeError('Invalid supplied Play situation');
  }
  for (const action of [...plays, ...events]) {
    const game = games.find(game => sameGame(game, action));
    if (!game) throw new RangeError('Missing Game reference');
    checkActionDetails({ action, game, players });
  }
  const key = (gameId: GameId, playId: PlayId) => `${gameId}:${playId}`;
  const groups = new Map<string, { ids: Set<EventId>; orders: Set<number>; events: Event[]; play: Play }>();
  for (const play of plays) {
    const id = key(play.gameId, play.playId);
    if (groups.has(id)) throw new RangeError(`Duplicate Play: ${id}`);
    groups.set(id, { ids: new Set(), orders: new Set(), events: [], play });
  }
  for (const event of events) {
    const id = key(event.gameId, event.playId);
    const group = groups.get(id);
    if (!group) throw new RangeError(`Event has no matching Play: ${id}`);
    if (group.ids.has(event.eventId)) throw new RangeError(`Duplicate Event identity: ${id}:${event.eventId}`);
    if (group.orders.has(event.eventOrder)) throw new RangeError(`Duplicate Event order: ${id}:${event.eventOrder}`);
    group.events.push(event);
    group.ids.add(event.eventId);
    group.orders.add(event.eventOrder);
  }
  checkPenaltyGroups({ plays, events, games });
  for (const [id, group] of groups) {
    if (group.ids.size === 0) throw new RangeError(`Play requires at least one Event: ${id}`);
    for (let order = 1; order <= group.orders.size; order++)
      if (!group.orders.has(order)) throw new RangeError(`Event order must be consecutive from 1: ${id}`);
    for (const event of group.events) {
      if (
        event.isPlayStart !== (event.eventOrder === 1) ||
        event.isPlayEnd !== (event.eventOrder === group.events.length)
      )
        throw new RangeError(`Event start/end flags must match first/last order: ${id}`);
      if (event.isPlayStart && event.possessionTeamId !== group.play.possessionTeamId)
        throw new RangeError(`Starting Event possession must match Play: ${id}`);
    }
    const game = games.find(game => game.gameId === group.play.gameId);
    if (!game) throw new RangeError('Missing Game reference');
    outcomes.push(
      checkPlayType({
        play: group.play,
        events: [...group.events].sort((a, b) => a.eventOrder - b.eventOrder),
        game,
        players,
        previousPlay: plays.find(p => p.gameId === group.play.gameId && p.playId === group.play.playId - 1),
        previousEvents: events
          .filter(e => e.gameId === group.play.gameId && e.playId === group.play.playId - 1)
          .sort((a, b) => a.eventOrder - b.eventOrder),
        followingPlay: plays.find(p => p.gameId === group.play.gameId && p.playId === group.play.playId + 1),
        followingEvents: events
          .filter(e => e.gameId === group.play.gameId && e.playId === group.play.playId + 1)
          .sort((a, b) => a.eventOrder - b.eventOrder),
        situation: situations.find(s => s.gameId === group.play.gameId && s.playId === group.play.playId),
        previousSituation: situations.find(s => s.gameId === group.play.gameId && s.playId === group.play.playId - 1),
      }),
    );
  }
  return outcomes;
}

export interface GameStatsIdentity extends GameIdentity {
  week: Week;
  teamId: TeamId;
  opponentTeamId: TeamId;
}
export interface PlayerGameStats extends GameStatsIdentity, PlayerMetrics {
  playerId: PlayerId;
  gamesPlayed: 0 | 1;
  snaps: null;
}
export interface TeamGameStats extends GameStatsIdentity, TeamMetrics {
  points: number;
  pointsQ1: number;
  pointsQ2: number;
  pointsQ3: number;
  pointsQ4: number;
  pointsOt: number;
}

function parseGameStatsIdentity(value: unknown): GameStatsIdentity {
  if (
    !isRecord(value) ||
    !isWeek(value.week) ||
    !isTeamId(value.teamId) ||
    !isTeamId(value.opponentTeamId) ||
    value.teamId === value.opponentTeamId
  )
    throw new TypeError('Invalid Game Stats identity');
  return { ...parseGameIdentity(value), week: value.week, teamId: value.teamId, opponentTeamId: value.opponentTeamId };
}
export function parsePlayerGameStats(value: unknown): PlayerGameStats {
  const identity = parseGameStatsIdentity(value);
  if (
    !isRecord(value) ||
    !isPlayerId(value.playerId) ||
    (value.gamesPlayed !== 0 && value.gamesPlayed !== 1) ||
    value.snaps !== null
  )
    throw new TypeError('Invalid Player Game Stats');
  return {
    ...identity,
    ...parsePlayerMetrics(value),
    playerId: value.playerId,
    gamesPlayed: value.gamesPlayed,
    snaps: value.snaps,
  };
}
export function parseTeamGameStats(value: unknown): TeamGameStats {
  const identity = parseGameStatsIdentity(value);
  if (
    !isRecord(value) ||
    !isInteger(value.points, 0) ||
    !isInteger(value.pointsQ1, 0) ||
    !isInteger(value.pointsQ2, 0) ||
    !isInteger(value.pointsQ3, 0) ||
    !isInteger(value.pointsQ4, 0) ||
    !isInteger(value.pointsOt, 0)
  )
    throw new TypeError('Invalid Team Game Stats');
  return {
    ...identity,
    ...parseTeamMetrics(value),
    points: value.points,
    pointsQ1: value.pointsQ1,
    pointsQ2: value.pointsQ2,
    pointsQ3: value.pointsQ3,
    pointsQ4: value.pointsQ4,
    pointsOt: value.pointsOt,
  };
}
