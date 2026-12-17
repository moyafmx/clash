import assert from 'node:assert/strict';
import { parseEvent, parseGameState, parsePlay } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildCancelledInterceptionFixture,
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPlayTypeGameFixture,
  buildTwoRushFixture,
  completeFixture,
  fixtureSidelineStats,
} from './support/game-fixtures.ts';
import { caseGame } from './support/play-cases.ts';
import { checkStatsRoundTrips } from './support/stored-game.ts';

dbTest('offensive touchdowns earn first downs and conversions are Team-only', async () => {
  const fixture = buildClosingGameFixture({ conversion: 'twoPointConversion' });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 1,
    firstDownsRush: 1,
    firstDownsPass: 0,
    twoPointAttempts: 1,
    twoPointMade: 1,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('Period-ending third-down gain earns an action first down and conversion', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'pass',
    branch: ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
  });
  fixture.states = fixture.states.map(s => (s.playId === 999 ? s : parseGameState({ ...s, down: 3, yardsToDown: 8 })));
  fixture.sidelineStats = fixtureSidelineStats(fixture);
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 1,
    firstDownsPass: 1,
    thirdDownAttempts: 1,
    thirdDownConversions: 1,
    fourthDownAttempts: 0,
  });
  await checkStatsRoundTrips([fixture]);
});

for (const down of [3, 4]) {
  dbTest(`down ${down} incomplete attempts count without conversions`, async () => {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: 'pass',
      branch: ['snap', 'dropback', 'passIncomplete'],
    });
    fixture.states = fixture.states.map(state =>
      state.playId === 999 ? state : parseGameState({ ...state, down, yardsToDown: 8 }),
    );
    completeFixture(fixture);
    assert.partialDeepStrictEqual(
      calculateGameStats(fixture).teams[0],
      down === 3
        ? { firstDowns: 0, thirdDownAttempts: 1, thirdDownConversions: 0 }
        : { firstDowns: 0, fourthDownAttempts: 1, fourthDownConversions: 0 },
    );
    await checkStatsRoundTrips([fixture]);
  });
}

dbTest('same-down first-down action is established by the next same-Drive state', async () => {
  const fixture = buildTwoRushFixture({ firstYards: 8, secondYards: 2 });
  fixture.states = fixture.states.map(state =>
    state.playId === 2
      ? parseGameState({ ...state, down: 1, yardsToDown: 10 })
      : state.playId === 1
        ? parseGameState({ ...state, yardsToDown: 8 })
        : state,
  );
  completeFixture(fixture);
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], { firstDowns: 1, firstDownsRush: 1 });
  await checkStatsRoundTrips([fixture]);
});

function retainedPenalty({ yards = 8, defense = true, replay = false } = {}) {
  const fixture = buildTwoRushFixture({ firstYards: yards, secondYards: 2 });
  const penalty = buildPenaltyGameFixture();
  const flag = penalty.events.find(event => event.eventName === 'flag');
  const accepted = penalty.events.find(event => event.eventName === 'penaltyAccepted');
  assert.ok(flag && accepted);
  const enforced = defense ? 10 : -5;
  fixture.plays = fixture.plays.map(play =>
    play.playId !== 1
      ? play
      : parsePlay({
          ...play,
          playType: 'penalty',
          mainPlayerId: defense ? null : 'pl1002',
          relatedPlayerId: defense ? 'pl1106' : null,
          relatedPlayerTeamId: defense ? 'NE' : null,
          yardGain: enforced,
        }),
  );
  fixture.events = [
    ...fixture.events.filter(event => event.playId === 1),
    parseEvent({
      ...flag,
      mainPlayerId: defense ? null : 'pl1002',
      relatedPlayerId: defense ? 'pl1106' : null,
      relatedPlayerTeamId: defense ? 'NE' : null,
    }),
    parseEvent({ ...accepted, eventDetails: 'tackOn', eventYards: enforced }),
  ]
    .map((event, index, events) =>
      parseEvent({ ...event, eventOrder: index + 1, isPlayStart: index === 0, isPlayEnd: index === events.length - 1 }),
    )
    .concat(fixture.events.filter(event => event.playId === 2));
  fixture.states = fixture.states.map(state =>
    state.playId === 1
      ? parseGameState({ ...state, down: 3, yardsToDown: 8 })
      : state.playId === 2
        ? parseGameState({ ...state, down: replay ? 3 : 1, yardsToDown: 10, yardsToGoal: 60 - yards - enforced })
        : parseGameState({ ...state, yardsToGoal: 58 - yards - enforced }),
  );
  fixture.finalSituation = { possessionTeamId: fixture.game.homeTeamId, yardsToGoal: 58 - yards - enforced };
  completeFixture(fixture);
  return fixture;
}

dbTest('one resulting first-down state does not double-count action and penalty awards', async () => {
  const fixture = retainedPenalty();
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 1,
    firstDownsRush: 1,
    firstDownsPenalty: 0,
    thirdDownAttempts: 1,
    thirdDownConversions: 1,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('penalty-only first down preserves retained action attempt without a conversion', async () => {
  const fixture = retainedPenalty({ yards: 3 });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 1,
    firstDownsRush: 0,
    firstDownsPenalty: 1,
    thirdDownAttempts: 1,
    thirdDownConversions: 0,
    rushYards: 5,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('offensive same-down replay excludes efficiency while preserving action yardage', async () => {
  const fixture = retainedPenalty({ yards: 3, defense: false, replay: true });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 0,
    thirdDownAttempts: 1,
    thirdDownConversions: 0,
    rushYards: 5,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('cancelled action has no attempts or first downs', async () => {
  const fixture = buildCancelledInterceptionFixture();
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 0,
    thirdDownAttempts: 0,
    fourthDownAttempts: 0,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('separate enforcement can establish both an action first down and a subsequent penalty first down', async () => {
  const fixture = retainedPenalty();
  const original = buildTwoRushFixture({ firstYards: 8, secondYards: 2 });
  const enforcement = fixture.plays[0];
  fixture.plays = [
    original.plays[0],
    parsePlay({ ...enforcement, playId: 2, driveNumber: 1, playOrder: 2, playDurationSeconds: 5 }),
    parsePlay({ ...original.plays[1], playId: 3, playOrder: 3, playDurationSeconds: 20 }),
  ];
  const firstEvents = fixture.events.filter(event => event.playId === 1 && event.eventName !== 'penaltyAccepted');
  const accepted = fixture.events.find(event => event.eventName === 'penaltyAccepted');
  assert.ok(accepted);
  fixture.events = [
    ...firstEvents.map((event, index) => parseEvent({ ...event, isPlayEnd: index === firstEvents.length - 1 })),
    parseEvent({ ...accepted, playId: 2, eventOrder: 1, isPlayStart: true, isPlayEnd: true }),
    ...fixture.events.filter(event => event.playId === 2).map(event => parseEvent({ ...event, playId: 3 })),
  ];
  const secondState = fixture.states.find(state => state.playId === 2);
  assert.ok(secondState);
  fixture.states = [
    fixture.states[0],
    parseGameState({ ...secondState, yardsToGoal: 52, clockSecondsRemaining: 25 }),
    parseGameState({ ...secondState, playId: 3, gameStateSequence: 3, clockSecondsRemaining: 20 }),
    fixture.states[2],
  ];
  fixture.outcomes = [
    fixture.outcomes[0],
    { ...fixture.outcomes[0], playId: fixture.plays[1].playId },
    { ...fixture.outcomes[1], playId: fixture.plays[2].playId },
  ];
  completeFixture(fixture);
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 2,
    firstDownsRush: 1,
    firstDownsPenalty: 1,
    thirdDownAttempts: 1,
    thirdDownConversions: 1,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('touchdowns earn fourth-down conversions even short of the recorded line to gain', async () => {
  const fixture = buildClosingGameFixture();
  fixture.states = fixture.states.map(state => (state.playId === 2 ? parseGameState({ ...state, down: 4 }) : state));
  fixture.plays = fixture.plays.map(play => (play.playId === 2 ? parsePlay({ ...play, yardGain: 5 }) : play));
  fixture.events = fixture.events.map(event =>
    event.playId === 2 && event.eventName === 'run' ? parseEvent({ ...event, eventYards: 5 }) : event,
  );
  completeFixture(fixture);
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    firstDowns: 1,
    firstDownsRush: 1,
    fourthDownAttempts: 1,
    fourthDownConversions: 1,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('return touchdowns never earn offensive first downs or conversions', async () => {
  const fixture = buildPlayTypeGameFixture({
    game: caseGame,
    playType: 'interception',
    branch: ['snap', 'dropback', 'interception', 'possessionChange', 'interceptionReturn', 'touchdown'],
  });
  fixture.states = fixture.states.map(state => (state.playId === 1 ? parseGameState({ ...state, down: 4 }) : state));
  completeFixture(fixture);
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[0], { firstDowns: 0, fourthDownAttempts: 1, fourthDownConversions: 0 });
  assert.partialDeepStrictEqual(stats.teams[1], { firstDowns: 0, fourthDownAttempts: 0 });
  await checkStatsRoundTrips([fixture]);
});

for (const family of ['pass', 'rush'] as const) {
  dbTest(`own-Team recovery retains the ${family} first-down family`, async () => {
    const fixture = buildPlayTypeGameFixture({
      game: caseGame,
      playType: family,
      branch:
        family === 'pass'
          ? ['snap', 'dropback', 'passComplete', 'fumble', 'fumbleRecovered', 'touchdown']
          : ['snap', 'handoff', 'run', 'fumble', 'fumbleRecovered', 'touchdown'],
      caseOptions: { eventYards: { 4: 52 } },
    });
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
      firstDowns: 1,
      firstDownsPass: family === 'pass' ? 1 : 0,
      firstDownsRush: family === 'rush' ? 1 : 0,
    });
    await checkStatsRoundTrips([fixture]);
  });
}
