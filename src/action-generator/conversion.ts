// Two Point Conversions, ported from GameSim's doTwoPointConversion: an even split between the pass and run scripts.
import type { ActionEvent, GameStateValues } from '../rulebook/types.ts';
import type { ActionContext, GeneratedAction } from './ball.ts';
import { generatePass } from './pass.ts';
import { generateRush } from './rush.ts';

/**
 * Runs the scrimmage script without fumbles, then rewrites its ending as a conversion: a touchdown becomes
 * `twoPointConversionGood`, an interception ends at the catch, and anything else adds `twoPointConversionFailed`.
 * A conversion is untimed.
 */
export function generateTwoPointConversion(context: ActionContext, state: GameStateValues): GeneratedAction {
  const conversion = { ...context, conversion: true };
  const action = context.random.next() < 0.5 ? generatePass(conversion, state) : generateRush(conversion, state);
  const events = action.events.map(event => ({ ...event }));
  const intercepted = events.findIndex(event => event.eventName === 'interception');
  const scored = intercepted >= 0 ? -1 : events.findIndex(event => event.eventName === 'touchdown');
  let kept: ActionEvent[];
  if (scored >= 0) {
    kept = events.slice(0, scored + 1);
    (kept[scored] as { eventName: string }).eventName = 'twoPointConversionGood';
  } else {
    kept = intercepted >= 0 ? events.slice(0, intercepted + 1) : events;
    kept.push({
      ...(kept.at(-1) as ActionEvent),
      eventName: 'twoPointConversionFailed',
      possessionTeamId: context.offense.team,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventYards: null,
      eventDetails: null,
    } as ActionEvent);
  }
  return {
    elapsedClockSeconds: 0,
    events: kept.map(
      (event, index) =>
        ({
          ...event,
          eventId: index + 1,
          eventOrder: index + 1,
          isPlayStart: index === 0,
          isPlayEnd: index === kept.length - 1,
        }) as ActionEvent,
    ),
  };
}
