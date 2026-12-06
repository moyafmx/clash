import type { Event, TeamId } from '../football-entities.ts';

export const clockEventNames = [
  'twoMinuteWarning',
  'endOfQuarter',
  'endOfHalf',
  'halftime',
  'endOfRegulation',
  'endOfOvertime',
  'endOfGame',
  'timeout',
] as const;
export type ClockEventName = (typeof clockEventNames)[number];
export const isClockEventName = (name: string): name is ClockEventName =>
  (clockEventNames as readonly string[]).includes(name);

export function checkClockEvents(events: readonly Event[], possessionTeamId: TeamId): void {
  const branch = events.map(event => event.eventName).join(',');
  if (
    ![
      'timeout',
      'twoMinuteWarning',
      'endOfQuarter',
      'endOfHalf,halftime',
      'endOfRegulation',
      'endOfRegulation,endOfGame',
      'endOfOvertime',
      'endOfOvertime,endOfGame',
    ].includes(branch)
  )
    throw new RangeError(`Unexpected Clock Event order: ${branch}`);
  for (const event of events) {
    if (
      event.possessionTeamId !== possessionTeamId ||
      !event.isRecorded ||
      event.mainPlayerId !== null ||
      event.relatedPlayerId !== null ||
      event.relatedPlayerTeamId !== null ||
      event.eventYards !== null ||
      (event.eventName === 'timeout'
        ? event.eventDetails !== 'possessionTeam' && event.eventDetails !== 'opponent'
        : event.eventDetails !== null)
    )
      throw new RangeError(`Invalid ${event.eventName} Event on Clock Play`);
  }
}
