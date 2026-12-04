import type {
  Event,
  GameState,
  GameStateRecords,
  Play,
  PlayContext,
  Player,
  PlayerGameStats,
  PlayTiming,
  TeamGameStats,
} from './football-entities.ts';
import { checkEvents, checkGameStates, checkPlays } from './football-entities.ts';

export type GameOutcome = Pick<Play, 'playId'> & Omit<PlayContext, 'initialState'>;
export type GameRecords = GameStateRecords & {
  events: readonly Event[];
  players: readonly Player[];
  outcomes?: readonly GameOutcome[];
};
export interface GameStatsResult {
  players: PlayerGameStats[];
  teams: TeamGameStats[];
}
export type GameStatsCalculator = (input: GameRecords) => GameStatsResult | Promise<GameStatsResult>;

export interface PlayTimelineEntry extends PlayTiming<GameState> {
  readonly followingState: GameState | undefined;
  readonly events: readonly Event[];
}

export interface GameTimeline {
  readonly plays: readonly PlayTimelineEntry[];
  readonly states: readonly GameState[];
}

/** Validate a Game and return its timeline. Supplied outcomes describe Rulebook adjudication. */
export function checkGameRecords(input: GameRecords): GameTimeline {
  checkGameStates(input);
  const { game, plays, events, players } = input;
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const stateByPlay = new Map(states.map((state, index) => [state.playId, { state, next: states[index + 1] }]));
  const playById = new Map<number, Play>(plays.map(play => [play.playId, play]));
  const situations = plays.map(play => {
    const link = stateByPlay.get(play.playId);
    if (!link) throw new RangeError('Missing Initial Game State');
    return {
      gameId: play.gameId,
      playId: play.playId,
      initialYardsToGoal: link.state.yardsToGoal,
      endingYardsToGoal: link.next?.yardsToGoal,
    };
  });
  const outcomes = checkEvents({ games: [game], players, plays, events, situations });
  const eventsByPlay = new Map<number, Event[]>();
  for (const event of events) {
    const group = eventsByPlay.get(event.playId);
    if (group) group.push(event);
    else eventsByPlay.set(event.playId, [event]);
  }
  for (const group of eventsByPlay.values()) group.sort((a, b) => a.eventOrder - b.eventOrder);
  const contexts = outcomes.map(outcome => {
    const link = stateByPlay.get(outcome.playId);
    const play = playById.get(outcome.playId);
    if (!link || !play) throw new RangeError('Missing Initial Game State or Play');
    const { state: initialState, next } = link;
    const actions = eventsByPlay.get(play.playId)?.filter(event => event.isRecorded) ?? [];
    const nextPlay = next && playById.get(next.playId);
    const implicitOutcome =
      outcome.touchdownTeamId === null &&
      ((play.playType === 'fieldGoal' &&
        actions.some(e => e.eventName === 'fieldGoalMissed') &&
        !actions.some(e => e.eventName === 'possessionChange')) ||
        ((play.playType === 'rush' || play.playType === 'pass') &&
          initialState.down === 4 &&
          play.yardGain !== null &&
          initialState.yardsToDown !== null &&
          play.yardGain < initialState.yardsToDown &&
          !actions.some(e => e.eventName === 'possessionChange')));
    // Next-state possession supplies the Rulebook's implicit award, not an invented Event.
    const adjudicated = implicitOutcome && next && !['kickoff', 'onsideKick'].includes(nextPlay?.playType ?? '');
    return {
      initialState,
      possessionTeamIdAfterPlay: adjudicated ? next.possessionTeamId : outcome.possessionTeamIdAfterEvents,
      touchdownTeamId: outcome.touchdownTeamId,
    };
  });
  if (input.outcomes) {
    const supplied = new Map<number, GameOutcome>(input.outcomes.map(outcome => [outcome.playId, outcome]));
    if (supplied.size !== plays.length || input.outcomes.length !== plays.length)
      throw new RangeError('Expected exactly one outcome per Play');
    for (const context of contexts) {
      const outcome = supplied.get(context.initialState.playId);
      if (!outcome || outcome.touchdownTeamId !== context.touchdownTeamId)
        throw new RangeError('Touchdown/conversion context disagrees with Events');
      if (outcome.possessionTeamIdAfterPlay !== context.possessionTeamIdAfterPlay)
        throw new RangeError('Supplied possession disagrees with Play outcome');
    }
  }
  const timeline = checkPlays({ plays, contexts, events }).map(timing => ({
    ...timing,
    followingState: stateByPlay.get(timing.play.playId)?.next,
    events: eventsByPlay.get(timing.play.playId) ?? [],
  }));
  const scoringNames = ['touchdown', 'fieldGoalGood', 'extraPointGood', 'twoPointConversionGood', 'safety'];
  for (const [index, entry] of timeline.entries()) {
    const { initialState: initial, followingState: next, play, events: actionEvents, endClock } = entry;
    if (!next) continue;
    if (
      actionEvents.some(e => !e.isRecorded && scoringNames.includes(e.eventName)) &&
      !actionEvents.some(e => e.isRecorded && scoringNames.includes(e.eventName)) &&
      (next.homeScore !== initial.homeScore || next.awayScore !== initial.awayScore)
    )
      throw new RangeError('Cancelled scoring Events cannot change the score');
    if (timeline[index + 1]?.continuation) continue;
    if (next.playId === 999) {
      const context = contexts.find(c => c.initialState.playId === play.playId);
      if (next.possessionTeamId !== context?.possessionTeamIdAfterPlay)
        throw new RangeError('Final possession disagrees with last Play outcome');
      if (
        next.period !== initial.period ||
        next.clockSecondsRemaining !== endClock ||
        next.clockRunStopStatus !== play.clockRunStopAfterPlay
      )
        throw new RangeError('Final Clock disagrees with last Play outcome');
    } else if (next.period === initial.period) {
      if (
        play.clockRunStopAfterPlay === 'running'
          ? next.clockSecondsRemaining > endClock
          : next.clockSecondsRemaining !== endClock
      )
        throw new RangeError(`${play.clockRunStopAfterPlay} Clock continuity disagrees with prior Play`);
    }
  }
  return { plays: timeline, states };
}
