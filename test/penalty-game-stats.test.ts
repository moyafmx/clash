import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parsePlay } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import {
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPuntPenaltyFixture,
  checkClosingGameFixture,
} from './support/game-fixtures.ts';
import { checkStatsRoundTrip } from './support/game-stats-db.ts';
import { buildDeclinedPenaltyFixture, buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';

test('accepted named penalties credit the Player and Team with absolute enforced yards', async () => {
  const fixture = buildPenaltyGameFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(p => p.playerId === 'pl1002'),
    { penalties: 1, penaltyYards: 10 },
  );
  assert.partialDeepStrictEqual(stats.teams[0], {
    penalties: 1,
    penaltyYards: 10,
    unassignedPenalties: 0,
    unassignedPenaltyYards: 0,
  });
  await checkStatsRoundTrip(fixture);
});

for (const defense of [false, true]) {
  test(`unnamed ${defense ? 'defensive' : 'offensive'} fouls retain explicit unassigned Team credit`, async () => {
    const fixture = buildPenaltyAttributionFixture({ defense, unnamed: true });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === (defense ? 'NE' : 'CLE')),
      {
        penalties: 1,
        penaltyYards: 10,
        unassignedPenalties: 1,
        unassignedPenaltyYards: 10,
      },
    );
    assert.equal(
      stats.players.reduce((sum, player) => sum + player.penalties, 0),
      0,
    );
    await checkStatsRoundTrip(fixture);
  });
}

test('Related Player defensive penalties receive the enforced yards', async () => {
  const fixture = buildPenaltyAttributionFixture({ defense: true });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(player => player.playerId === 'pl1106'),
    { penalties: 1, penaltyYards: 10 },
  );
  await checkStatsRoundTrip(fixture);
});

test('zero-yard accepted enforcement still counts a penalty', async () => {
  const fixture = buildPenaltyAttributionFixture({ yards: 0 });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], { penalties: 1, penaltyYards: 0 });
  await checkStatsRoundTrip(fixture);
});

test('offsetting fouls count neither penalties nor enforcement yards', async () => {
  const fixture = buildPenaltyGameFixture({ offset: true });
  for (const team of calculateGameStats(fixture).teams)
    assert.partialDeepStrictEqual(team, { penalties: 0, penaltyYards: 0 });
  await checkStatsRoundTrip(fixture);
});

test('separate enforcement credits the named fouler from the preceding action', async () => {
  const fixture = buildPuntPenaltyFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(player => player.playerId === 'pl1102'),
    { penalties: 1, penaltyYards: 5 },
  );
  await checkStatsRoundTrip(fixture);
});

test('ambiguous same-Team flags credit only the first matching flag', async () => {
  const fixture = buildPenaltyAttributionFixture({ duplicateFlag: true });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.players.find(player => player.playerId === 'pl1002'),
    { penalties: 1, penaltyYards: 10 },
  );
  assert.partialDeepStrictEqual(
    stats.players.find(player => player.playerId === 'pl1001'),
    { penalties: 0, penaltyYards: 0 },
  );
  assert.partialDeepStrictEqual(stats.teams[0], { penalties: 1, penaltyYards: 10 });
  await checkStatsRoundTrip(fixture);
});

test('declined flags preserve action statistics and add no penalty credit', async () => {
  const fixture = buildDeclinedPenaltyFixture();
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    penalties: 0,
    penaltyYards: 0,
    rushYards: 8,
  });
  await checkStatsRoundTrip(fixture);
});

test('accepted enforcement during an extra-point action still counts the foul', async () => {
  const fixture = buildClosingGameFixture();
  const penalty = buildPenaltyGameFixture();
  const flag = penalty.events.find(event => event.eventName === 'flag');
  const accepted = penalty.events.find(event => event.eventName === 'penaltyAccepted');
  assert.ok(flag && accepted);
  fixture.plays = fixture.plays.map(play =>
    play.playId === 3
      ? parsePlay({
          ...play,
          playType: 'penalty',
          mainPlayerId: 'pl1002',
          relatedPlayerId: null,
          relatedPlayerTeamId: null,
          yardGain: -5,
        })
      : play,
  );
  const conversion = [
    ...fixture.events.filter(event => event.playId === 3),
    parseEvent({ ...flag, playId: 3 }),
    parseEvent({ ...accepted, playId: 3, eventYards: -5, eventDetails: 'tackOn' }),
  ].map((event, index, events) =>
    parseEvent({ ...event, eventOrder: index + 1, isPlayStart: index === 0, isPlayEnd: index === events.length - 1 }),
  );
  fixture.events = [
    ...fixture.events.filter(event => event.playId < 3),
    ...conversion,
    ...fixture.events.filter(event => event.playId > 3),
  ];
  checkClosingGameFixture(fixture);
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], { penalties: 1, penaltyYards: 5, xpMade: 1 });
  await checkStatsRoundTrip(fixture);
});
