import assert from 'node:assert/strict';
import { parseEvent, parsePlay } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildClosingGameFixture,
  buildPenaltyGameFixture,
  buildPuntPenaltyFixture,
  completeFixture,
} from './support/game-fixtures.ts';
import { buildDeclinedPenaltyFixture, buildPenaltyAttributionFixture } from './support/penalty-stat-fixtures.ts';
import { checkStatsRoundTrips } from './support/stored-game.ts';

/** The fouler's only recorded involvement is the accepted foul, which credits him nothing: his Snap Count alone makes
 * the Game played. */
function assertFoulOnlyInvolvement(
  fixture: { sidelineStats: readonly { playerId: string; snaps: number }[] },
  stats: ReturnType<typeof calculateGameStats>,
  playerId: string,
) {
  const player = stats.players.find(p => p.playerId === playerId);
  assert.ok(player);
  const snaps = fixture.sidelineStats.find(count => count.playerId === playerId)?.snaps;
  assert.ok(snaps, 'the fouler was on the field');
  assert.equal(player.snaps, snaps);
  assert.equal(player.gamesPlayed, 1, 'a Snap Count makes a Game played');
  assert.ok(!('penalties' in player) && !('penaltyYards' in player), 'Players carry no penalty metrics');
  assert.deepEqual(
    Object.entries(player).filter(
      ([key, value]) => typeof value === 'number' && value !== 0 && !['week', 'gamesPlayed', 'snaps'].includes(key),
    ),
    [],
  );
}

dbTest('accepted named penalties count for the fouler Team, not the fouler', async () => {
  const fixture = buildPenaltyGameFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(stats.teams[0], { teamId: 'CLE', penalties: 1, penaltyYards: 10 });
  assert.partialDeepStrictEqual(stats.teams[1], { penalties: 0, penaltyYards: 0 });
  assertFoulOnlyInvolvement(fixture, stats, 'pl1002');
  await checkStatsRoundTrips([fixture]);
});

for (const defense of [false, true]) {
  dbTest(`unnamed ${defense ? 'defensive' : 'offensive'} fouls count in the fouling Team total`, async () => {
    const fixture = buildPenaltyAttributionFixture({ defense, unnamed: true });
    const stats = calculateGameStats(fixture);
    assert.partialDeepStrictEqual(
      stats.teams.find(team => team.teamId === (defense ? 'NE' : 'CLE')),
      { penalties: 1, penaltyYards: 10 },
    );
    await checkStatsRoundTrips([fixture]);
  });
}

dbTest('Related Player defensive penalties count for the defending Team', async () => {
  const fixture = buildPenaltyAttributionFixture({ defense: true });
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.teams.find(team => team.teamId === 'NE'),
    { penalties: 1, penaltyYards: 10 },
  );
  assertFoulOnlyInvolvement(fixture, stats, 'pl1106');
  await checkStatsRoundTrips([fixture]);
});

dbTest('zero-yard accepted enforcement still counts a penalty', async () => {
  const fixture = buildPenaltyAttributionFixture({ yards: 0 });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], { penalties: 1, penaltyYards: 0 });
  await checkStatsRoundTrips([fixture]);
});

dbTest('offsetting fouls count neither penalties nor enforcement yards', async () => {
  const fixture = buildPenaltyGameFixture({ offset: true });
  for (const team of calculateGameStats(fixture).teams)
    assert.partialDeepStrictEqual(team, { penalties: 0, penaltyYards: 0 });
  await checkStatsRoundTrips([fixture]);
});

dbTest('separate enforcement counts the foul from the preceding action', async () => {
  const fixture = buildPuntPenaltyFixture();
  const stats = calculateGameStats(fixture);
  assert.partialDeepStrictEqual(
    stats.teams.find(team => team.teamId === 'NE'),
    { penalties: 1, penaltyYards: 5 },
  );
  assertFoulOnlyInvolvement(fixture, stats, 'pl1102');
  await checkStatsRoundTrips([fixture]);
});

dbTest('ambiguous same-Team flags count one penalty', async () => {
  const fixture = buildPenaltyAttributionFixture({ duplicateFlag: true });
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], { penalties: 1, penaltyYards: 10 });
  await checkStatsRoundTrips([fixture]);
});

dbTest('declined flags preserve action statistics and add no penalty credit', async () => {
  const fixture = buildDeclinedPenaltyFixture();
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
    penalties: 0,
    penaltyYards: 0,
    rushYards: 8,
  });
  await checkStatsRoundTrips([fixture]);
});

dbTest('accepted enforcement during an extra-point action still counts the foul', async () => {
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
  completeFixture(fixture);
  assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], { penalties: 1, penaltyYards: 5, xpMade: 1 });
  await checkStatsRoundTrips([fixture]);
});
