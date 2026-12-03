import type {
  Event,
  GameStateRecords,
  Play,
  PlayContext,
  Player,
  PlayerGameStats,
  TeamGameStats,
} from './football-entities.ts';
import { checkEvents, checkGameStates, checkPlays } from './football-entities.ts';
import { isContinuationFumble } from './play-types.ts';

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

/** Validate records together; supplied outcomes describe Rulebook adjudication, not new Events. */
export function checkGameRecords(input: GameRecords): void {
  checkGameStates(input);
  const { game, plays, states, events, players } = input;
  const situations = plays.map(play => {
    const initial = states.find(s => s.playId === play.playId);
    if (!initial) throw new RangeError('Missing Initial Game State');
    const next = states
      .filter(s => s.gameId === play.gameId && s.playId > play.playId)
      .sort((a, b) => a.playId - b.playId)[0];
    return {
      gameId: play.gameId,
      playId: play.playId,
      initialYardsToGoal: initial.yardsToGoal,
      endingYardsToGoal: next?.yardsToGoal,
    };
  });
  const outcomes = checkEvents({ games: [game], players, plays, events, situations });
  const contexts = outcomes.map(outcome => {
    const initialState = states.find(s => s.gameId === outcome.gameId && s.playId === outcome.playId);
    const play = plays.find(p => p.gameId === outcome.gameId && p.playId === outcome.playId);
    if (!initialState || !play) throw new RangeError('Missing Initial Game State or Play');
    const actions = events.filter(e => e.gameId === play.gameId && e.playId === play.playId && e.isRecorded);
    const next = states
      .filter(s => s.gameId === play.gameId && s.playId > play.playId)
      .sort((a, b) => a.playId - b.playId)[0];
    const nextPlay = plays.find(p => p.gameId === play.gameId && p.playId === next?.playId);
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
  checkPlays({ plays, contexts, events });
  const ordered = [...states].sort((a, b) => a.playId - b.playId);
  const clockStarts = new Map<number, number>();
  for (const [i, initial] of ordered.entries()) {
    if (initial.playId === 999) continue;
    const play = plays.find(p => p.gameId === game.gameId && p.playId === initial.playId);
    const next = ordered[i + 1];
    if (!play || !next) continue;
    const scoringNames = ['touchdown', 'fieldGoalGood', 'extraPointGood', 'twoPointConversionGood', 'safety'];
    const actionEvents = events.filter(e => e.gameId === play.gameId && e.playId === play.playId);
    if (
      actionEvents.some(e => !e.isRecorded && scoringNames.includes(e.eventName)) &&
      !actionEvents.some(e => e.isRecorded && scoringNames.includes(e.eventName)) &&
      (next.homeScore !== initial.homeScore || next.awayScore !== initial.awayScore)
    )
      throw new RangeError('Cancelled scoring Events cannot change the score');
    const endClock = (clockStarts.get(play.playId) ?? initial.clockSecondsRemaining) - play.playDurationSeconds;
    const nextPlay = plays.find(p => p.playId === next.playId);
    if (
      nextPlay &&
      isContinuationFumble({
        play: nextPlay,
        events: events.filter(e => e.playId === nextPlay.playId),
        previousPlay: play,
        previousEvents: events.filter(e => e.playId === play.playId),
      })
    ) {
      clockStarts.set(nextPlay.playId, endClock);
      continue;
    }
    if (next.playId === 999) {
      const context = contexts.find(
        c => c.initialState.gameId === game.gameId && c.initialState.playId === play.playId,
      );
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
}
