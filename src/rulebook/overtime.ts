import type { Event, Play, TeamId } from '../football-entities.ts';
import { opposingTeamOf } from './shared.ts';
import type { GameStateValues, OvertimeHistory, RulebookInput, RulebookResult } from './types.ts';

export const OVERTIME_PERIOD_SECONDS = 600;
export const OVERTIME_TIMEOUTS = 2;

export function checkOvertimeHistory(state: GameStateValues, lastUsedPlayId: number, history?: OvertimeHistory) {
  if (state.clockSecondsRemaining > OVERTIME_PERIOD_SECONDS) throw new RangeError('Overtime Clock cannot exceed 10:00');
  if (!history) return;
  const { plays, events } = history;
  const belongs = (record: Play | Event) =>
    record.gameId === state.gameId && record.leagueId === state.leagueId && record.seasonId === state.seasonId;
  const ids = new Set(plays.map(play => play.playId));
  if (
    (plays.length > 0 && plays[0].playType !== 'kickoff') ||
    plays.some((play, index) => !belongs(play) || play.playId !== lastUsedPlayId - plays.length + index + 1) ||
    events.some(event => !belongs(event) || !ids.has(event.playId) || event.eventName === 'endOfOvertime')
  )
    throw new RangeError('Expected this Game’s recorded overtime Plays through the preceding Play');
}

export function overtimeReadyToDecide(input: RulebookInput, result: RulebookResult): boolean {
  const plays = [...(input.overtimeHistory?.plays ?? []), ...result.plays];
  const firstReceiver = plays[0]?.possessionTeamId;
  const eventsByPlay = new Map<number, Event[]>();
  for (const event of [...(input.overtimeHistory?.events ?? []), ...result.events]) {
    if (!event.isRecorded) continue;
    const group = eventsByPlay.get(event.playId) ?? [];
    group.push(event);
    eventsByPlay.set(event.playId, group);
  }
  const completed = new Set<TeamId>();
  let active: TeamId | undefined;
  let firstScoreless = false;
  const finish = (outcome: 'score' | 'empty') => {
    if (active === undefined) return;
    if (active === firstReceiver && !completed.has(active)) firstScoreless = outcome === 'empty';
    completed.add(active);
    active = undefined;
  };
  const possess = (team: TeamId) => {
    if (active === team) return;
    finish('empty');
    active = team;
  };
  for (const play of plays) {
    if (['clock', 'penalty', 'extraPoint', 'twoPointConversion'].includes(play.playType)) continue;
    // A free kick gives the receivers their opportunity even when the kicking Team recovers it.
    possess(
      play.playType === 'onsideKick'
        ? opposingTeamOf(input.initialState, play.possessionTeamId)
        : play.possessionTeamId,
    );
    for (const event of (eventsByPlay.get(play.playId) ?? []).sort((a, b) => a.eventOrder - b.eventOrder)) {
      if (event.eventName === 'possessionChange') possess(opposingTeamOf(input.initialState, event.possessionTeamId));
      if (event.eventName === 'onsideKickSuccessful') possess(play.possessionTeamId);
      if (event.eventName === 'touchdown' || event.eventName === 'fieldGoalGood') finish('score');
      if (event.eventName === 'safety') finish('empty');
    }
  }
  // A missed kick or turnover on downs can award a new series without a possessionChange Event.
  if (result.resultingState.down !== null) possess(result.resultingState.possessionTeamId);
  return firstScoreless || completed.size === 2;
}

export function possessionScoreMargin(state: GameStateValues): number {
  const homeMargin = state.homeScore - state.awayScore;
  return state.possessionTeamId === state.homeTeamId ? homeMargin : -homeMargin;
}

export function conversionCanChangeWinner(margin: number): boolean {
  return margin >= -2 && margin <= 0;
}
