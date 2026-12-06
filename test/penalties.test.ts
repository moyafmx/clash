import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parsePlay } from '../src/football-entities.ts';
import { checkEvents } from '../src/record-checks.ts';
import { caseGame, casePlayers, makePlayCase } from './support/play-cases.ts';

function penaltyEvent(name: string, order: number, details: string | null, yards: number | null) {
  return parseEvent({
    leagueId: caseGame.leagueId,
    seasonId: caseGame.seasonId,
    gameId: caseGame.gameId,
    playId: 1,
    eventId: 200 + order,
    eventOrder: order,
    eventName: name,
    eventDetails: details,
    isRecorded: true,
    possessionTeamId: caseGame.homeTeamId,
    mainPlayerId: name === 'flag' ? 'pl1002' : null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    eventYards: yards,
    isPlayStart: order === 1,
    isPlayEnd: name !== 'flag',
  });
}

test('accepted pre-snap foul is a Penalty Play with actual enforced yards', () => {
  const play = parsePlay({
    ...makePlayCase('rush', ['snap', 'run', 'tackleInbounds']).plays[0],
    playType: 'penalty',
    mainPlayerId: 'pl1002',
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: -5,
  });
  const outcomes = checkEvents({
    games: [caseGame],
    players: casePlayers,
    plays: [play],
    events: [penaltyEvent('flag', 1, 'falseStart', null), penaltyEvent('penaltyAccepted', 2, 'scrimmage', -5)],
  });
  assert.equal(outcomes[0].possessionTeamIdAfterEvents, caseGame.homeTeamId);
  assert.equal(outcomes[0].touchdownTeamId, null);
});

test('accepted holding cancels action and scores without removing historical Events', () => {
  const fixture = makePlayCase('rush', ['snap', 'handoff', 'run', 'touchdown']);
  const actions = fixture.events.map(e => parseEvent({ ...e, isRecorded: false, isPlayEnd: false }));
  const flag = parseEvent({ ...penaltyEvent('flag', 5, 'holding', null), isPlayStart: false });
  const accepted = penaltyEvent('penaltyAccepted', 6, 'scrimmage', -10);
  const play = parsePlay({
    ...fixture.plays[0],
    playType: 'penalty',
    mainPlayerId: 'pl1002',
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: -10,
  });
  const input = { ...fixture, plays: [play], events: [...actions, flag, accepted] };
  const [outcome] = checkEvents(input);
  assert.equal(outcome.touchdownTeamId, null);
  assert.equal(outcome.possessionTeamIdAfterEvents, caseGame.homeTeamId);
  assert.throws(
    () =>
      checkEvents({
        ...input,
        events: input.events.map(e =>
          e.eventName === 'penaltyAccepted'
            ? parseEvent({ ...e, eventName: 'penaltyDeclined', eventDetails: null, eventYards: null })
            : e,
        ),
      }),
    /Cancelled Event/,
  );
});

test('declined foul leaves recorded action and original Yard Gain intact', () => {
  const fixture = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const flag = parseEvent({ ...penaltyEvent('flag', 2, 'holding', null), isPlayStart: false });
  const events = [
    fixture.events[0],
    flag,
    ...fixture.events.slice(1),
    penaltyEvent('penaltyDeclined', 5, null, null),
  ].map((e, i) => parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === 4 }));
  checkEvents({ ...fixture, events });
  assert.equal(fixture.plays[0].yardGain, 8);
});

test('two declined flags do not consume an independent following false start', () => {
  const f = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const namedFlag = (id: number) => parseEvent({ ...penaltyEvent('flag', 1, 'holding', null), eventId: id });
  const declined = (id: number) => parseEvent({ ...penaltyEvent('penaltyDeclined', 1, null, null), eventId: id });
  const first = [...f.events, namedFlag(300), namedFlag(301), declined(302), declined(303)].map((e, i, a) =>
    parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === a.length - 1 }),
  );
  const secondPlay = parsePlay({
    ...f.plays[0],
    playId: 2,
    playType: 'penalty',
    mainPlayerId: 'pl1002',
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: -5,
    playOrder: 2,
  });
  const second = [penaltyEvent('flag', 1, 'falseStart', null), penaltyEvent('penaltyAccepted', 2, 'scrimmage', -5)].map(
    e => parseEvent({ ...e, playId: 2 }),
  );
  checkEvents({ ...f, plays: [f.plays[0], secondPlay], events: [...first, ...second] });
});

test('two-flag acceptance follows decline and the final outcome ends its Play', () => {
  const f = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const play = parsePlay({ ...f.plays[0], playType: 'penalty', mainPlayerId: 'pl1002', yardGain: -10 });
  const cancelled = f.events.map(e => parseEvent({ ...e, isRecorded: false }));
  const firstFlag = penaltyEvent('flag', 1, 'holding', null);
  const secondFlag = parseEvent({ ...firstFlag, eventId: 400 });
  const decline = penaltyEvent('penaltyDeclined', 1, null, null);
  const accept = penaltyEvent('penaltyAccepted', 1, 'scrimmage', -10);
  const sequence = [cancelled[0], firstFlag, decline, cancelled[1], secondFlag, cancelled[2], accept];
  const events = sequence.map((e, i, a) =>
    parseEvent({ ...e, eventId: 500 + i, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === a.length - 1 }),
  );
  checkEvents({ ...f, plays: [play], events });
  assert.throws(
    () =>
      checkEvents({
        ...f,
        plays: [play],
        events: events.map(e =>
          e.eventName === 'penaltyDeclined'
            ? parseEvent({ ...e, eventName: 'penaltyAccepted', eventDetails: 'scrimmage', eventYards: -10 })
            : e,
        ),
      }),
    /combination/,
  );
  const trailing = [...events.slice(0, -2), events.at(-1), events.at(-2)]
    .filter(e => e !== undefined)
    .map((e, i, a) => parseEvent({ ...e, eventOrder: i + 1, isPlayEnd: i === a.length - 1 }));
  assert.throws(() => checkEvents({ ...f, plays: [play], events: trailing }), /Final penalty outcome/);
});

test('a recorded interception and cancelled return are followed by separate enforcement', () => {
  const f = makePlayCase('pass', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]);
  const flag = parseEvent({
    ...penaltyEvent('flag', 1, 'holding', null),
    possessionTeamId: 'NE',
    mainPlayerId: 'pl1102',
    isPlayStart: false,
    // Spec Q9: the spot foul's flag locates the foul.
    eventYards: 5,
  });
  const events = [
    ...f.events.slice(0, 4),
    flag,
    ...f.events.slice(4).map(e => parseEvent({ ...e, isRecorded: false })),
  ].map((e, i, a) => parseEvent({ ...e, eventOrder: i + 1, isPlayEnd: i === a.length - 1 }));
  const play = parsePlay({ ...f.plays[0], yardGain: 15 });
  const enforcement = parsePlay({
    ...play,
    playId: 2,
    playType: 'penalty',
    possessionTeamId: 'NE',
    mainPlayerId: 'pl1102',
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    driveNumber: null,
    playOrder: null,
    yardGain: -10,
  });
  const accepted = parseEvent({
    ...penaltyEvent('penaltyAccepted', 1, 'spotFoul', -10),
    playId: 2,
    possessionTeamId: 'NE',
  });
  const [outcome] = checkEvents({ ...f, plays: [play, enforcement], events: [...events, accepted] });
  assert.equal(outcome.possessionTeamIdAfterEvents, 'NE');
  assert.throws(() => checkEvents({ ...f, plays: [play], events }), /combination|Cancelled/);
  assert.throws(
    () =>
      checkEvents({
        ...f,
        plays: [play, enforcement],
        events: [...events, parseEvent({ ...accepted, eventYards: 10 })],
      }),
    /direction/,
  );
});

test('independent unnamed penalty does not inherit a preceding declined Player foul', () => {
  const f = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const first = [
    ...f.events,
    penaltyEvent('flag', 4, 'holding', null),
    penaltyEvent('penaltyDeclined', 5, null, null),
  ].map((e, i, all) =>
    parseEvent({ ...e, eventId: 100 + i, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
  );
  const penalty = parsePlay({
    ...f.plays[0],
    playId: 2,
    playType: 'penalty',
    mainPlayerId: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: -5,
    playOrder: 2,
  });
  const second = [
    parseEvent({
      ...penaltyEvent('flag', 1, 'holding', null),
      eventDetails: 'offensiveDelayOfGame',
      mainPlayerId: null,
      playId: 2,
    }),
    parseEvent({ ...penaltyEvent('penaltyAccepted', 2, 'scrimmage', -5), playId: 2 }),
  ];
  checkEvents({ ...f, plays: [f.plays[0], penalty], events: [...first, ...second] });
});

test('split enforcement grouping keeps adjacent Plays together across multiple Games', () => {
  const f = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  const actionEvents = [...f.events, penaltyEvent('flag', 4, 'holding', null)].map((e, i, all) =>
    parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
  );
  const penalty = parsePlay({
    ...f.plays[0],
    playId: 2,
    playType: 'penalty',
    mainPlayerId: 'pl1002',
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
    yardGain: -10,
    playOrder: 2,
  });
  const enforcement = parseEvent({ ...penaltyEvent('penaltyAccepted', 1, 'tackOn', -10), playId: 2 });
  const gameTwo = { ...caseGame, gameId: parsePlay({ ...f.plays[0], gameId: 'gm0002' }).gameId };
  const second = makePlayCase('rush', ['snap', 'run', 'tackleInbounds']);
  checkEvents({
    games: [caseGame, gameTwo],
    players: casePlayers,
    plays: [f.plays[0], penalty, ...second.plays.map(p => parsePlay({ ...p, gameId: gameTwo.gameId }))],
    events: [...actionEvents, enforcement, ...second.events.map(e => parseEvent({ ...e, gameId: gameTwo.gameId }))],
  });
});
