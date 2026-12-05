import { type Event, type GameState, type Play, parseEvent, parsePlay } from './football-entities.ts';

type GameStateValues = Omit<GameState, 'playId' | 'gameStateSequence'>;
type ActionEvent = Omit<Event, 'gameId' | 'leagueId' | 'seasonId' | 'playId' | 'eventId' | 'eventName'> & {
  eventId: number;
  eventName: string;
};

export interface RulebookInput {
  initialState: GameStateValues;
  events: readonly ActionEvent[];
  elapsedClockSeconds: number;
  startingPlayType: Play['playType'];
  lastUsedPlayId: number;
}

export interface RulebookResult {
  plays: readonly Play[];
  events: readonly Event[];
  resultingState: GameStateValues;
  allowedPlayTypes: ReadonlySet<Play['playType']>;
}

export function adjudicatePlay(input: RulebookInput): RulebookResult {
  switch (input.startingPlayType) {
    case 'kickoff':
      return adjudicateOpeningKickoffTouchback(input);
    default:
      throw new RangeError(`Unsupported Rulebook starting Play Type: ${input.startingPlayType}`);
  }
}

function adjudicateOpeningKickoffTouchback(input: RulebookInput): RulebookResult {
  const { lastUsedPlayId, initialState, elapsedClockSeconds } = input;
  if (lastUsedPlayId !== 0 || initialState.period !== 'Q1')
    throw new RangeError('The Rulebook currently supports opening Kickoff touchbacks');
  if (
    !Number.isInteger(elapsedClockSeconds) ||
    elapsedClockSeconds < 0 ||
    elapsedClockSeconds >= initialState.clockSecondsRemaining ||
    initialState.clockRunStopStatus !== 'stopped' ||
    initialState.clockSecondsRemaining <= 0 ||
    initialState.down !== null ||
    initialState.yardsToDown !== null
  )
    throw new RangeError('Invalid Clock or Down for an opening Kickoff touchback');

  if (initialState.yardsToGoal !== 35) throw new RangeError('Opening Kickoff must start at the kicking Team’s own 35');
  const { leagueId, seasonId, gameId, possessionTeamId, homeTeamId, awayTeamId } = initialState;
  if (homeTeamId === awayTeamId || (possessionTeamId !== homeTeamId && possessionTeamId !== awayTeamId))
    throw new RangeError('Opening Kickoff requires a receiving Team in the Game');

  const playId = lastUsedPlayId + 1;
  const identity = { leagueId, seasonId, gameId, playId };
  const events = input.events.map(event => parseEvent({ ...event, ...identity }));
  const [kick, firstTouch, end] = events;
  if (
    events.length !== 3 ||
    kick?.eventName !== 'kickoff' ||
    firstTouch?.eventName !== 'kickFirstTouch' ||
    end?.eventName !== 'touchback'
  )
    throw new RangeError('Expected kickoff, kickFirstTouch, and touchback in action order');

  if (firstTouch.eventDetails === null && elapsedClockSeconds !== 0)
    throw new RangeError('A direct opening Kickoff touchback does not consume Game Clock time');

  if (
    new Set(events.map(event => event.eventId)).size !== events.length ||
    events.some(
      (event, index) =>
        event.possessionTeamId !== possessionTeamId ||
        !event.isRecorded ||
        event.eventOrder !== index + 1 ||
        event.isPlayStart !== (index === 0) ||
        event.isPlayEnd !== (index === events.length - 1),
    )
  )
    throw new RangeError('Invalid Event identity, order, boundary, or possession for opening Kickoff');

  const kickingTeam = possessionTeamId === homeTeamId ? awayTeamId : homeTeamId;
  if (
    kick.mainPlayerId !== null ||
    kick.relatedPlayerId === null ||
    kick.relatedPlayerTeamId !== kickingTeam ||
    kick.eventYards === null ||
    end.mainPlayerId !== null ||
    end.eventYards !== null ||
    end.relatedPlayerId !== kick.relatedPlayerId ||
    end.relatedPlayerTeamId !== kickingTeam
  )
    throw new RangeError('Invalid kicker or Event Yards for opening Kickoff touchback');

  const play = parsePlay({
    ...identity,
    playType: 'kickoff',
    possessionTeamId,
    driveNumber: null,
    playOrder: null,
    mainPlayerId: null,
    relatedPlayerId: kick.relatedPlayerId,
    relatedPlayerTeamId: kickingTeam,
    yardGain: null,
    playDurationSeconds: elapsedClockSeconds,
    clockRunStopAfterPlay: 'stopped',
  });
  const awardedYardLine = firstTouch.eventDetails === 'landingZone' ? 20 : 35;

  return {
    plays: [play],
    events,
    resultingState: {
      leagueId,
      seasonId,
      gameId,
      homeTeamId,
      awayTeamId,
      possessionTeamId,
      homeScore: initialState.homeScore,
      awayScore: initialState.awayScore,
      homeTimeouts: initialState.homeTimeouts,
      awayTimeouts: initialState.awayTimeouts,
      down: 1,
      yardsToDown: 10,
      yardsToGoal: 100 - awardedYardLine,
      period: initialState.period,
      clockSecondsRemaining: initialState.clockSecondsRemaining - elapsedClockSeconds,
      clockRunStopStatus: 'stopped',
    },
    allowedPlayTypes: new Set(['rush', 'pass', 'punt', 'fieldGoal']),
  };
}
