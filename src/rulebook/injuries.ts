// The Rulebook ignores injury Events: it adjudicates the action without them, then records the injury last on the
// action's final Play, with that Play's possession.

import { withoutInjuries } from '../football-entities/event.ts';
import { parseEvent } from '../football-entities.ts';
import type { RulebookInput, RulebookResult } from './types.ts';

export function adjudicateWithoutInjuries(
  input: RulebookInput,
  adjudicate: (input: RulebookInput) => RulebookResult,
): RulebookResult {
  const injuries = input.events.filter(event => event.eventName === 'injury');
  if (!injuries.length) return adjudicate(input);
  const [injury] = injuries;
  if (!injury || injuries.length > 1 || input.events.at(-1) !== injury)
    throw new RangeError('An action records at most one injury, as its last Event');
  const result = adjudicate({ ...input, events: withoutInjuries(input.events) });
  // The action's final Play: neither a Clock Play nor a separate enforcement Penalty Play after it.
  const play = result.plays
    .filter((play, offset) => play.playType !== 'clock' && !(play.playType === 'penalty' && offset > 0))
    .at(-1);
  if (!play) throw new RangeError('An injury requires an action Play');
  const own = result.events.filter(event => event.playId === play.playId);
  const last = own.at(-1);
  if (!last) throw new RangeError('An injury requires an action Play');
  // The injury takes the possession before it on its Play; the hurt Player is the Main Player only on that Team.
  const possessionTeamId = last.possessionTeamId;
  const playerId = injury.mainPlayerId ?? injury.relatedPlayerId;
  const teamId = injury.mainPlayerId === null ? injury.relatedPlayerTeamId : injury.possessionTeamId;
  const onPossessionTeam = teamId === possessionTeamId;
  const recorded = parseEvent({
    ...injury,
    possessionTeamId,
    mainPlayerId: onPossessionTeam ? playerId : null,
    relatedPlayerId: onPossessionTeam ? null : playerId,
    relatedPlayerTeamId: onPossessionTeam ? null : teamId,
    leagueId: play.leagueId,
    seasonId: play.seasonId,
    gameId: play.gameId,
    playId: play.playId,
    eventId: Math.max(...own.map(event => event.eventId)) + 1,
    eventOrder: own.length + 1,
  });
  const events = result.events.flatMap(event =>
    event === last ? [parseEvent({ ...event, isPlayEnd: false }), recorded] : [event],
  );
  return { ...result, events };
}
