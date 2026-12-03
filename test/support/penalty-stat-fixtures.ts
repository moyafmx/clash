import { parseEvent, parsePlay } from '../../src/football-entities.ts';
import { buildPenaltyGameFixture, checkClosingGameFixture } from './game-fixtures.ts';

export function buildPenaltyAttributionFixture({
  defense = false,
  unnamed = false,
  yards = defense ? 10 : -10,
  duplicateFlag = false,
}: {
  defense?: boolean;
  unnamed?: boolean;
  yards?: number;
  duplicateFlag?: boolean;
} = {}) {
  const fixture = buildPenaltyGameFixture();
  const mainPlayerId = !unnamed && !defense ? 'pl1002' : null;
  const relatedPlayerId = !unnamed && defense ? 'pl1106' : null;
  const relatedPlayerTeamId = relatedPlayerId ? 'NE' : null;
  fixture.plays = fixture.plays.map(play =>
    parsePlay({ ...play, mainPlayerId, relatedPlayerId, relatedPlayerTeamId, yardGain: yards }),
  );
  fixture.events = fixture.events
    .flatMap(event => {
      if (event.eventName === 'flag') {
        const flag = parseEvent({
          ...event,
          mainPlayerId,
          relatedPlayerId,
          relatedPlayerTeamId,
          eventDetails: unnamed ? (defense ? 'defensiveDelayOfGame' : 'offensiveDelayOfGame') : 'holding',
        });
        return duplicateFlag
          ? [
              flag,
              parseEvent({ ...flag, eventId: 501, mainPlayerId: 'pl1001' }),
              parseEvent({
                ...flag,
                eventId: 503,
                eventName: 'penaltyDeclined',
                eventDetails: null,
                mainPlayerId: null,
                relatedPlayerId: null,
                relatedPlayerTeamId: null,
              }),
            ]
          : [flag];
      }
      return [event.eventName === 'penaltyAccepted' ? parseEvent({ ...event, eventYards: yards }) : event];
    })
    .map((event, index, events) =>
      parseEvent({ ...event, eventOrder: index + 1, isPlayStart: index === 0, isPlayEnd: index === events.length - 1 }),
    );
  checkClosingGameFixture(fixture);
  return fixture;
}

export function buildDeclinedPenaltyFixture() {
  const fixture = buildPenaltyGameFixture();
  fixture.plays = fixture.plays.map(play =>
    parsePlay({
      ...play,
      playType: 'rush',
      mainPlayerId: 'pl1000',
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      yardGain: 8,
    }),
  );
  fixture.events = fixture.events.map(event =>
    event.eventName === 'penaltyAccepted'
      ? parseEvent({ ...event, eventName: 'penaltyDeclined', eventDetails: null, eventYards: null })
      : parseEvent({ ...event, isRecorded: true }),
  );
  checkClosingGameFixture(fixture);
  return fixture;
}
