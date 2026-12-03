import type { GameStatInput } from './game-stat-credit.ts';
import type { TeamMetrics } from './game-stat-metrics.ts';
import { getAcceptedFouls } from './game-stat-penalties.ts';
import type { TeamId } from './model.ts';

export type AdvancementStats = Pick<
  TeamMetrics,
  | 'firstDowns'
  | 'firstDownsRush'
  | 'firstDownsPass'
  | 'firstDownsPenalty'
  | 'thirdDownAttempts'
  | 'thirdDownConversions'
  | 'fourthDownAttempts'
  | 'fourthDownConversions'
  | 'twoPointAttempts'
  | 'twoPointMade'
>;
const empty = (): AdvancementStats => ({
  firstDowns: 0,
  firstDownsRush: 0,
  firstDownsPass: 0,
  firstDownsPenalty: 0,
  thirdDownAttempts: 0,
  thirdDownConversions: 0,
  fourthDownAttempts: 0,
  fourthDownConversions: 0,
  twoPointAttempts: 0,
  twoPointMade: 0,
});

/** Credit observable awards; a resulting first down alone cannot establish two awards. */
export function calculateAdvancementStats(input: GameStatInput) {
  const home = empty();
  const away = empty();
  const team = (id: TeamId) => (id === input.game.homeTeamId ? home : away);
  const plays = [...input.plays].sort((a, b) => a.playId - b.playId);
  const states = [...input.states].sort((a, b) => a.playId - b.playId);
  const initialState = (playId: number) => states.filter(state => state.playId === playId)[0];
  const followingState = (playId: number) => states.filter(state => state.playId > playId)[0];
  const fouls = getAcceptedFouls(input);
  const actionAwards = new Set<number>();
  for (const play of plays) {
    const stats = team(play.possessionTeamId);
    const actions = input.events
      .filter(
        event =>
          event.playId === play.playId &&
          event.isRecorded &&
          !['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset'].includes(event.eventName),
      )
      .sort((a, b) => a.eventOrder - b.eventOrder);
    if (play.playType === 'twoPointConversion') {
      stats.twoPointAttempts++;
      if (actions.some(event => event.eventName === 'twoPointConversionGood')) stats.twoPointMade++;
      continue;
    }
    if (play.playType === 'extraPoint') continue;
    const initial = initialState(play.playId);
    const next = followingState(play.playId);
    const nextPlay = plays.find(candidate => candidate.playId === next.playId);
    const changes = actions.some(event => event.eventName === 'possessionChange');
    let family: 'rush' | 'pass' | null = null;
    let gain = 0;
    let attempt = false;
    let blocked = false;
    let touchdown = false;
    for (const [index, event] of actions.entries()) {
      if (event.eventName === 'possessionChange') break;
      if (event.eventName === 'puntBlocked' || event.eventName === 'fieldGoalBlocked') blocked = true;
      if (['passIncomplete', 'interception', 'sack'].includes(event.eventName)) attempt = true;
      if (event.eventName === 'passComplete') {
        family = 'pass';
        attempt = true;
        gain += event.eventYards ?? 0;
      } else if (
        event.eventName === 'run' ||
        event.eventName === 'kneel' ||
        (event.eventName === 'fumble' && actions[index - 1]?.eventName === 'dropback')
      ) {
        family = 'rush';
        if (!blocked) attempt = true;
        gain += event.eventYards ?? 0;
      } else if (event.eventName === 'sack') {
        family = 'rush';
        gain += event.eventYards ?? 0;
      } else if (['fumbleRecovered', 'puntRecovered', 'fieldGoalRecovered'].includes(event.eventName)) {
        if (blocked && event.eventYards !== null) family = 'rush';
        if (family !== null) gain += event.eventYards ?? 0;
      } else if (event.eventName === 'touchdown' && family !== null) touchdown = true;
    }
    const relatedFouls = fouls.filter(foul => foul.flagPlayId === play.playId || foul.playId === play.playId);
    const replayed = relatedFouls.some(foul => {
      const award = followingState(foul.playId);
      return (
        foul.teamId === play.possessionTeamId &&
        award.possessionTeamId === play.possessionTeamId &&
        award.down === initial.down
      );
    });
    const defensiveFoul = relatedFouls.some(foul => foul.teamId !== play.possessionTeamId);
    const reached = initial.yardsToDown !== null && gain >= initial.yardsToDown;
    const observedReset =
      next.possessionTeamId === play.possessionTeamId &&
      next.down === 1 &&
      nextPlay?.driveNumber === play.driveNumber &&
      play.driveNumber !== null;
    const periodEnded = next.playId === 999 || next.period !== initial.period;
    const first =
      initial.down !== null &&
      family !== null &&
      !changes &&
      !replayed &&
      (touchdown || (observedReset && (reached || !defensiveFoul)) || (periodEnded && reached));
    if (first) {
      actionAwards.add(play.playId);
      if (family === 'pass') stats.firstDownsPass++;
      else stats.firstDownsRush++;
    }
    if (attempt && !replayed && initial.down === 3) {
      stats.thirdDownAttempts++;
      if (first) stats.thirdDownConversions++;
    }
    if (attempt && !replayed && initial.down === 4) {
      stats.fourthDownAttempts++;
      if (first) stats.fourthDownConversions++;
    }
  }
  for (const foul of fouls) {
    if (foul.flagPlayId === foul.playId && actionAwards.has(foul.playId)) continue;
    const initial = initialState(foul.playId);
    const next = followingState(foul.playId);
    if (
      initial.down === null ||
      initial.yardsToDown === null ||
      foul.teamId === initial.possessionTeamId ||
      next.possessionTeamId !== initial.possessionTeamId ||
      next.down !== 1
    )
      continue;
    const gained = initial.yardsToGoal - next.yardsToGoal;
    const reset =
      initial.down !== 1 ||
      gained >= initial.yardsToDown ||
      (next.yardsToDown !== null && next.yardsToDown > initial.yardsToDown - gained);
    if (reset) team(initial.possessionTeamId).firstDownsPenalty++;
  }
  for (const stats of [home, away])
    stats.firstDowns = stats.firstDownsRush + stats.firstDownsPass + stats.firstDownsPenalty;
  return { team };
}
