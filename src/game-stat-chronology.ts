import type { GameStatsInput } from './game-stat-contract.ts';
import { recordedMovement } from './game-stat-movement.ts';
import type { Event } from './model.ts';
import { isContinuationFumble } from './play-types.ts';

export function gameStatChronology(input: GameStatsInput) {
  const plays = [...input.plays].sort((a, b) => a.playId - b.playId);
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const events = new Map<number, Event[]>();
  for (const event of input.events) {
    const group = events.get(event.playId);
    if (group) group.push(event);
    else events.set(event.playId, [event]);
  }
  const followingState = (id: number) => states.find(state => state.playId > id);
  let endClock = 0;
  const timeline = plays.map((play, index) => {
    const previousPlay = plays[index - 1];
    const all = events.get(play.playId) ?? [];
    const previousEvents = events.get(previousPlay?.playId) ?? [];
    const recorded = all.filter(event => event.isRecorded);
    const continuation = isContinuationFumble({ play, events: all, previousPlay, previousEvents });
    const linkedEnforcement =
      play.playType === 'penalty' &&
      !recorded.some(event => event.eventName === 'flag') &&
      previousEvents.some(event => event.isRecorded && event.eventName === 'flag');
    const state = states.find(state => state.playId === play.playId);
    if (!state) throw new RangeError(`Missing initial state for Play ${play.playId}`);
    endClock = (continuation ? endClock : state.clockSecondsRemaining) - play.playDurationSeconds;
    return { play, state, recorded, actions: recordedMovement(recorded), continuation, linkedEnforcement, endClock };
  });
  return {
    timeline,
    followingState,
    puntAward(index: number) {
      let touchback = false;
      for (let cursor = index; ; cursor++) {
        const current = timeline[cursor];
        touchback ||= current.recorded.some(event => event.eventName === 'touchback');
        const next = timeline[cursor + 1];
        if (!next?.continuation && !next?.linkedEnforcement)
          return { touchback, awarded: followingState(current.play.playId) };
      }
    },
  };
}

export type GameStatChronology = ReturnType<typeof gameStatChronology>;
