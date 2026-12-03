import type { GameStatChronology } from './game-stat-chronology.ts';
import type { GameStatInput } from './game-stat-credit.ts';
import type { TeamId } from './model.ts';

/** Accounts for the observed Game Clock timeline, including copied continuation snapshots. */
export function calculatePossessionStats(input: GameStatInput, chronology: GameStatChronology) {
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
  const drives = new Set<number>();
  let actionTeam = input.game.homeTeamId;
  for (const [index, { play, state, continuation, linkedEnforcement, endClock }] of chronology.timeline.entries()) {
    if (!continuation && !linkedEnforcement) {
      actionTeam =
        play.playType === 'onsideKick'
          ? play.possessionTeamId === input.game.homeTeamId
            ? input.game.awayTeamId
            : input.game.homeTeamId
          : play.possessionTeamId;
    }
    credit(actionTeam, play.playDurationSeconds);
    if (play.driveNumber !== null && !drives.has(play.driveNumber)) {
      drives.add(play.driveNumber);
      const total = totals.find(row => row.teamId === play.possessionTeamId);
      if (total) {
        total.drives++;
        total.driveStartYards += 100 - state.yardsToGoal;
      }
    }
    const next = chronology.timeline[index + 1];
    if (next && play.clockRunStopAfterPlay === 'running' && !next.continuation) {
      const nextState = next.state;
      const gap = state.period === nextState.period ? endClock - nextState.clockSecondsRemaining : endClock;
      credit(next.linkedEnforcement ? actionTeam : nextState.possessionTeamId, gap);
    }
  }
  return totals;
}
