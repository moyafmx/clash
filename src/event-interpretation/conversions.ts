import type { PlayerId, PlayerInvolvement, TeamId } from '../football-entities.ts';
import { readCompletionOrSack, readSnapOpening, readTackleEnding } from './scrimmage-readers.ts';
import { checkPossession, type EventFacts, expectShape, type RecordedAction } from './shape.ts';

type ConversionInterpretation<T extends EventFacts> = PlayerInvolvement & {
  events: readonly T[];
  possessionTeamId: TeamId;
  snapperId: PlayerId;
} & (
    | {
        playType: 'extraPoint';
        kickerId: PlayerId;
        result: 'good' | 'missed' | 'blocked';
        points: 0 | 1;
      }
    | {
        playType: 'twoPointConversion';
        quarterback: PlayerId;
        result: 'good' | 'failed';
        ending: 'twoPointConversionGood' | 'tackleInbounds' | 'playerOutbounds' | 'passIncomplete' | 'interception';
        movement: number;
        points: 0 | 2;
      }
  );

/**
 * A Conversion is identified by its context, not its Events: a Two Point Conversion reuses scrimmage openings.
 * Every Conversion keeps the scoring Team's possession; an interception only fails the attempt.
 */
export function interpretConversion<T extends EventFacts>(
  context: RecordedAction<T> & { conversionType: 'extraPoint' | 'twoPointConversion'; initialYardsToGoal?: number },
): ConversionInterpretation<T> {
  const { events, possessionTeamId: offense, opposingTeamId: defense } = context;
  checkPossession(context);
  if (context.conversionType === 'twoPointConversion') return interpretTwoPointConversion(context);
  const [snap, kick, result] = events;
  expectShape(
    snap,
    { name: 'snap', main: 'present', related: 'present', relatedTeam: offense, yards: null },
    'snap requires related Player on the kicking Team',
  );
  expectShape(
    kick,
    { name: 'extraPointKick', main: 'present', related: null },
    'Expected extraPointKick by the kicker',
  );
  if (kick.eventYards !== null) throw new RangeError('extraPointKick has incorrect Event Yards');
  const kicker = kick.mainPlayerId;
  const blocked = result?.eventName === 'extraPointBlocked';
  if (
    (result?.eventName !== 'extraPointGood' && result?.eventName !== 'extraPointMissed' && !blocked) ||
    result.mainPlayerId !== kicker ||
    (blocked
      ? result.relatedPlayerId === null || result.relatedPlayerTeamId !== defense
      : result.relatedPlayerId !== null)
  )
    throw new RangeError('Expected an Extra Point result by the kicker');
  if (result.eventYards !== null) throw new RangeError(`${result.eventName} has incorrect Event Yards`);
  if (events.length !== 3) throw new RangeError('Unexpected trailing Event');
  return {
    playType: 'extraPoint',
    events,
    possessionTeamId: offense,
    snapperId: snap.relatedPlayerId,
    kickerId: kicker,
    mainPlayerId: kicker,
    ...(blocked && result.relatedPlayerId !== null
      ? { relatedPlayerId: result.relatedPlayerId, relatedPlayerTeamId: defense }
      : { relatedPlayerId: null, relatedPlayerTeamId: null }),
    result: blocked ? 'blocked' : result.eventName === 'extraPointGood' ? 'good' : 'missed',
    points: result.eventName === 'extraPointGood' && result.isRecorded ? 1 : 0,
  };
}

function interpretTwoPointConversion<T extends EventFacts>(
  context: RecordedAction<T> & { initialYardsToGoal?: number },
): ConversionInterpretation<T> {
  const { events, possessionTeamId: offense, opposingTeamId: defense, initialYardsToGoal } = context;
  if (events.some(event => event.eventName === 'fumble' || event.eventName.startsWith('fumble')))
    throw new RangeError('Two Point Conversion cannot record a fumble');
  const {
    quarterback,
    center,
    carrier: openingCarrier,
    participants: openingPlayers,
    index: afterOpening,
  } = readSnapOpening(events, offense);
  let index = afterOpening;
  let carrier = openingCarrier;
  let participants = openingPlayers;
  const dropback = events[index - 1]?.eventName === 'dropback';
  const action = events[index++];
  if (!action || action.mainPlayerId !== carrier) throw new RangeError('Missing conversion action');
  const common = {
    events,
    possessionTeamId: offense,
    snapperId: center,
    quarterback,
    playType: 'twoPointConversion' as const,
  };
  const failure = (
    ending: 'passIncomplete' | 'interception' | 'tackleInbounds' | 'playerOutbounds',
    movement: number,
  ) => {
    const failed = events[index];
    if (
      failed?.eventName !== 'twoPointConversionFailed' ||
      failed.mainPlayerId !== null ||
      failed.relatedPlayerId !== null ||
      failed.eventYards !== null ||
      index + 1 !== events.length
    )
      throw new RangeError('Expected twoPointConversionFailed as the final Event');
    return { ...common, ...participants, result: 'failed' as const, ending, movement, points: 0 as const };
  };
  if (action.eventName === 'passIncomplete') {
    if (!dropback || (action.relatedPlayerId !== null && action.relatedPlayerTeamId !== offense))
      throw new RangeError('Invalid incomplete Pass');
    if (action.relatedPlayerId !== null)
      participants = {
        mainPlayerId: quarterback,
        relatedPlayerId: action.relatedPlayerId,
        relatedPlayerTeamId: offense,
      };
    return failure('passIncomplete', 0);
  }
  expectShape(action, { yards: 'present' }, `${action.eventName} requires movement Event Yards`);
  if (action.eventName === 'interception') {
    if (!dropback || action.relatedPlayerId === null || action.relatedPlayerTeamId !== defense)
      throw new RangeError('Invalid interception');
    participants = { mainPlayerId: quarterback, relatedPlayerId: action.relatedPlayerId, relatedPlayerTeamId: defense };
    return failure('interception', 0);
  }
  if (action.eventName === 'passComplete' || action.eventName === 'sack') {
    participants = readCompletionOrSack(action, { dropback, quarterback, offense, defense });
    if (action.eventName === 'passComplete') carrier = participants.relatedPlayerId;
  } else if (action.eventName !== 'run' || action.relatedPlayerId !== null)
    throw new RangeError('Expected a supported conversion action');
  const movement = action.isRecorded ? action.eventYards : 0;

  const result = events[index];
  if (result?.eventName === 'twoPointConversionGood') {
    if (action.eventName === 'sack') throw new RangeError('Sack requires inbounds tackle');
    expectShape(result, { main: carrier, related: null, yards: null }, 'twoPointConversionGood requires the scorer');
    if (index + 1 !== events.length) throw new RangeError('Unexpected trailing Event');
    if (initialYardsToGoal !== undefined && action.isRecorded && action.eventYards < initialYardsToGoal)
      throw new RangeError('A successful conversion must reach the goal line');
    return {
      ...common,
      ...participants,
      result: 'good',
      ending: 'twoPointConversionGood',
      movement,
      points: result.isRecorded ? 2 : 0,
    };
  }
  const stop = readTackleEnding(events, index, carrier, defense);
  if (stop.ending.eventName === 'touchdown') throw new RangeError('Conversion cannot record touchdown');
  if (action.eventName === 'sack' && stop.ending.eventName !== 'tackleInbounds')
    throw new RangeError('Sack requires inbounds tackle');
  if (initialYardsToGoal !== undefined && action.isRecorded && action.eventYards >= initialYardsToGoal)
    throw new RangeError('A stopped conversion must end short of the goal line');
  index = stop.index;
  return failure(stop.ending.eventName, movement);
}
