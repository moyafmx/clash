import type { GameStatInput, MetricCredit } from './game-stat-credit.ts';
import type { Event, PlayerId, TeamId } from './model.ts';
import { foulTypes, isFoulType } from './penalties.ts';

export interface AcceptedFoul {
  playId: number;
  flagPlayId: number;
  teamId: TeamId;
  playerId: PlayerId | null;
  yards: number;
}

/** Attribute accepted outcomes to their own flags, or the preceding action's flags. */
export function getAcceptedFouls(input: GameStatInput): AcceptedFoul[] {
  const other = (teamId: TeamId) => (teamId === input.game.homeTeamId ? input.game.awayTeamId : input.game.homeTeamId);
  const flagTeam = (flag: Event): TeamId => {
    if (flag.mainPlayerId !== null) return flag.possessionTeamId;
    if (flag.relatedPlayerId !== null && flag.relatedPlayerTeamId !== null) return flag.relatedPlayerTeamId;
    return isFoulType(flag.eventDetails) && foulTypes[flag.eventDetails] === 'defense'
      ? other(flag.possessionTeamId)
      : flag.possessionTeamId;
  };
  return input.events
    .filter(event => event.isRecorded && event.eventName === 'penaltyAccepted')
    .sort((a, b) => a.playId - b.playId || a.eventOrder - b.eventOrder)
    .map(accepted => {
      const own = input.events.filter(
        event => event.playId === accepted.playId && event.isRecorded && event.eventName === 'flag',
      );
      const play = input.plays.find(play => play.playId === accepted.playId);
      const flags = (
        own.length || play?.playType !== 'penalty'
          ? own
          : input.events.filter(
              event => event.playId === accepted.playId - 1 && event.isRecorded && event.eventName === 'flag',
            )
      ).sort((a, b) => a.eventOrder - b.eventOrder);
      const yards = accepted.eventYards ?? 0;
      const penalizedTeam = yards < 0 ? accepted.possessionTeamId : other(accepted.possessionTeamId);
      const selected =
        flags.length === 1 || yards === 0 ? flags[0] : flags.find(flag => flagTeam(flag) === penalizedTeam);
      if (!selected) throw new RangeError('Accepted penalty has no matching flag');
      return {
        playId: accepted.playId,
        flagPlayId: selected.playId,
        teamId: flagTeam(selected),
        playerId: selected.mainPlayerId ?? selected.relatedPlayerId,
        yards: Math.abs(yards),
      };
    });
}

export function calculatePenaltyCredits(input: GameStatInput): MetricCredit[] {
  return getAcceptedFouls(input).flatMap(foul => [
    { metric: 'penalties', teamId: foul.teamId, playerId: foul.playerId, value: 1, action: String(foul.playId) },
    {
      metric: 'penaltyYards',
      teamId: foul.teamId,
      playerId: foul.playerId,
      value: foul.yards,
      action: String(foul.playId),
    },
  ]);
}
