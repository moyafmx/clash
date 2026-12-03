import type { GameStatChronology } from './game-stat-chronology.ts';
import type { GameStatInput, MetricCredit } from './game-stat-credit.ts';
import type { Event, TeamId } from './model.ts';

/** Defensive action credit follows its actual movement and ending, never the whole Play label. */
export function calculateDefenseCredits(input: GameStatInput, chronology: GameStatChronology): MetricCredit[] {
  const credits: MetricCredit[] = [];
  const other = (teamId: TeamId) => (teamId === input.game.homeTeamId ? input.game.awayTeamId : input.game.homeTeamId);
  const credit = ({
    metric,
    event,
    playerId,
    teamId = other(event.possessionTeamId),
  }: {
    metric: MetricCredit['metric'];
    event: Event;
    playerId: MetricCredit['playerId'];
    teamId?: TeamId;
  }) => credits.push({ metric, teamId, playerId, value: 1, action: String(event.playId) });
  for (const { play, actions } of chronology.timeline) {
    if (play.playType === 'extraPoint' || play.playType === 'twoPointConversion') continue;
    for (const { event, previous, next, movement } of actions) {
      if (event.eventName === 'sack') {
        credit({ metric: 'sacks', event, playerId: event.relatedPlayerId });
        credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
        if (next?.eventName === 'fumble') credit({ metric: 'tacklesSolo', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'interception') {
        credit({ metric: 'interceptions', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'fumble' && event.relatedPlayerId !== null) {
        credit({ metric: 'forcedFumbles', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'fumbleRecovered' || event.eventName === 'fumbleLost') {
        credit({
          metric: 'fumbleRecoveries',
          event,
          playerId: event.relatedPlayerId,
          teamId: event.eventName === 'fumbleRecovered' ? event.possessionTeamId : other(event.possessionTeamId),
        });
      } else if (event.eventName === 'tackleAssist') {
        credit({ metric: 'tacklesAssisted', event, playerId: event.relatedPlayerId });
        if (
          (movement?.eventName === 'run' && movement.eventYards !== null && movement.eventYards < 0) ||
          (movement?.eventName === 'sack' && movement.relatedPlayerId !== event.relatedPlayerId)
        )
          credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
      } else if (
        (event.eventName === 'tackleInbounds' || event.eventName === 'tackleOutbounds') &&
        event.relatedPlayerId !== null
      ) {
        credit({
          metric: previous?.eventName === 'tackleAssist' ? 'tacklesAssisted' : 'tacklesSolo',
          event,
          playerId: event.relatedPlayerId,
        });
        if (movement?.eventName === 'run' && movement.eventYards !== null && movement.eventYards < 0)
          credit({ metric: 'tacklesForLoss', event, playerId: event.relatedPlayerId });
      } else if (event.eventName === 'safety') {
        const tackler =
          previous?.eventName === 'tackleInbounds' || previous?.eventName === 'tackleOutbounds'
            ? previous.relatedPlayerId
            : null;
        credit({ metric: 'safeties', event, playerId: tackler });
      }
    }
  }
  return credits;
}
