import type { GameStatInput } from './game-stat-credit.ts';
import type { TeamId } from './model.ts';

/** Accounts for the observed Game Clock timeline, including copied continuation snapshots. */
export function calculatePossessionStats(input: GameStatInput) {
  const totals = [input.game.homeTeamId, input.game.awayTeamId].map(teamId => ({
    teamId,
    drives: 0,
    driveStartYards: 0,
    timeOfPossession: 0,
  }));
  const credit = (teamId: TeamId, seconds: number) => {
    const total = totals.find(row => row.teamId === teamId);
    if (total) total.timeOfPossession += seconds;
  };
  const plays = [...input.plays].sort((a, b) => a.playId - b.playId);
  const states = new Map(input.states.map(state => [state.playId, state]));
  const hasFlag = (playId: number) =>
    input.events.some(event => event.playId === playId && event.isRecorded && event.eventName === 'flag');
  const continuation = (index: number) => plays[index]?.playType === 'fumble' && plays[index]?.driveNumber === null;
  const linked = (index: number) =>
    index > 0 &&
    plays[index].playType === 'penalty' &&
    !hasFlag(plays[index].playId) &&
    hasFlag(plays[index - 1].playId);
  const drives = new Set<number>();
  let actionTeam = input.game.homeTeamId;
  let endClock = 0;
  for (const [index, play] of plays.entries()) {
    const state = states.get(play.playId);
    if (!state) throw new RangeError(`Missing initial state for Play ${play.playId}`);
    if (!continuation(index) && !linked(index)) {
      actionTeam =
        play.playType === 'onsideKick'
          ? play.possessionTeamId === input.game.homeTeamId
            ? input.game.awayTeamId
            : input.game.homeTeamId
          : play.possessionTeamId;
    }
    const startClock = continuation(index) ? endClock : state.clockSecondsRemaining;
    endClock = startClock - play.playDurationSeconds;
    credit(actionTeam, play.playDurationSeconds);
    if (play.driveNumber !== null && !drives.has(play.driveNumber)) {
      drives.add(play.driveNumber);
      const total = totals.find(row => row.teamId === play.possessionTeamId);
      if (total) {
        total.drives++;
        total.driveStartYards += 100 - state.yardsToGoal;
      }
    }
    const next = plays[index + 1];
    const nextState = states.get(next?.playId ?? 999);
    if (nextState && next && play.clockRunStopAfterPlay === 'running' && !continuation(index + 1)) {
      const gap = state.period === nextState.period ? endClock - nextState.clockSecondsRemaining : endClock;
      credit(linked(index + 1) ? actionTeam : nextState.possessionTeamId, gap);
    }
  }
  return totals;
}
