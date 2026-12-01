import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkEvents, checkPlays, parseEvent, parseGame, parsePlay, parsePlayer } from '../src/model.ts';
import { documentedBranches, makePlayCase } from './support/play-cases.ts';

const game = parseGame({ gameId: 'gm0001', seasonId: 'TEST', week: 1, homeTeamId: 'CLE', awayTeamId: 'NE' });
const input = {
  gameId: game.gameId,
  playId: 1,
  driveNumber: null,
  playOrder: null,
  playType: 'kickoff',
  possessionTeamId: game.homeTeamId,
  mainPlayerId: null,
  relatedPlayerId: null,
  relatedPlayerTeamId: null,
  yardGain: null,
  playDurationSeconds: 0,
  clockRunStopAfterPlay: 'stopped',
};

test('the eight-type catalogue supports transitions without allocating a Drive', () => {
  for (const playType of [
    'kickoff',
    'onsideKick',
    'extraPoint',
    'twoPointConversion',
    'rush',
    'pass',
    'punt',
    'fieldGoal',
  ]) {
    const transition = ['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].includes(playType);
    const play = parsePlay({
      ...input,
      playType,
      driveNumber: transition ? null : 1,
      playOrder: transition ? null : 1,
    });
    assert.equal(play.playType, playType);
  }
  for (const playType of ['run', 'kneel']) assert.throws(() => parsePlay({ ...input, playType }));
  for (const patch of [{ driveNumber: 1 }, { playOrder: 1 }, { playType: 'rush' }])
    assert.throws(() => parsePlay({ ...input, ...patch }));
  const plays = [parsePlay(input), parsePlay({ ...input, playId: 2, playType: 'rush', driveNumber: 1, playOrder: 1 })];
  checkPlays({
    plays,
    contexts: plays.map(play => ({
      initialState: {
        gameId: game.gameId,
        playId: play.playId,
        gameStateSequence: play.playId,
        possessionTeamId: game.homeTeamId,
        clockSecondsRemaining: 30,
      },
      possessionTeamIdAfterPlay: game.homeTeamId,
      touchdownTeamId: null,
    })),
  });
});

test('Kickoff requires its distinct kick and outcome with the recorded kicker', async () => {
  const { buildKickoffTouchbackFixture } = await import('./support/game-fixtures.ts');
  const fixture = buildKickoffTouchbackFixture();
  checkEvents({ ...fixture, games: [fixture.game] });
  assert.throws(() =>
    checkEvents({
      ...fixture,
      games: [fixture.game],
      events: fixture.events.map(e => ({ ...e, relatedPlayerId: null, relatedPlayerTeamId: null })),
    }),
  );
  assert.throws(() =>
    checkEvents({ ...fixture, games: [fixture.game], events: [{ ...fixture.events[0], isPlayEnd: true }] }),
  );
});

test('every documented Kickoff branch validates its actual participants and ending', () => {
  const branches = documentedBranches('kickoff');
  assert.equal(branches.length, 6);
  for (const branch of branches) checkEvents(makePlayCase('kickoff', branch));
});

test('Rush supports bounded recovery branches and rejects wrong net Yard Gain', () => {
  const branches = documentedBranches('rush');
  assert.equal(branches.length, 43);
  for (const branch of branches) {
    const fixture = makePlayCase('rush', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 123 })] }));
  }
});

test('Pass validates all documented branches and preserves pre-Event possession', () => {
  const branches = documentedBranches('pass');
  assert.equal(branches.length, 43);
  for (const branch of branches) {
    const fixture = makePlayCase('pass', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 123 })] }));
    assert.throws(() =>
      checkEvents({
        ...fixture,
        events: fixture.events.map((e, i) => (i === 1 ? { ...e, possessionTeamId: game.awayTeamId } : e)),
      }),
    );
  }
});

test('Punt validates all normal and blocked branches with no Play Yard Gain', () => {
  const branches = documentedBranches('punt');
  assert.equal(branches.length, 19);
  for (const branch of branches) {
    const fixture = makePlayCase('punt', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('Punt, Extra Point, and Field Goal snaps accept any same-Team OL regardless of Player Unit', () => {
  for (const type of ['punt', 'extraPoint', 'fieldGoal'] satisfies Array<'punt' | 'extraPoint' | 'fieldGoal'>) {
    const fixture = makePlayCase(type, documentedBranches(type)[0]);
    const snap = fixture.events[0];
    assert.equal(snap.eventName, 'snap');
    const snapper = fixture.players.find(player => player.playerId === snap.relatedPlayerId);
    assert.ok(snapper);
    for (const detailedPosition of ['LT', 'LG', 'C', 'RG', 'RT', 'LS']) {
      const players = fixture.players.map(player =>
        player.playerId === snapper.playerId
          ? parsePlayer({
              ...player,
              position: 'OL',
              detailedPosition,
              playerUnit: detailedPosition === 'LS' ? 'kicking' : 'offense',
            })
          : player,
      );
      assert.doesNotThrow(() => checkEvents({ ...fixture, players }), `${type}: ${detailedPosition}`);
    }
    const nonLineman = parsePlayer({ ...snapper, position: 'QB', detailedPosition: 'QB', playerUnit: 'offense' });
    assert.throws(
      () =>
        checkEvents({
          ...fixture,
          players: fixture.players.map(player => (player.playerId === snapper.playerId ? nonLineman : player)),
        }),
      /OL/,
    );
    const opposingLineman = fixture.players.find(
      player => player.teamId !== snapper.teamId && player.position === 'OL',
    );
    assert.ok(opposingLineman);
    assert.throws(
      () =>
        checkEvents({
          ...fixture,
          events: fixture.events.map(event =>
            event.eventName === 'snap'
              ? parseEvent({
                  ...event,
                  relatedPlayerId: opposingLineman.playerId,
                  relatedPlayerTeamId: opposingLineman.teamId,
                })
              : event,
          ),
        }),
      /requires related Player/,
    );
  }
});

test('Extra Point permits only its three immediately terminal kick results', () => {
  const branches = documentedBranches('extraPoint');
  assert.equal(branches.length, 3);
  for (const branch of branches) {
    const fixture = makePlayCase('extraPoint', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('Field Goal distinguishes scoring distance from blocked-kick field movement', () => {
  const branches = documentedBranches('fieldGoal');
  assert.equal(branches.length, 10);
  for (const branch of branches) {
    const fixture = makePlayCase('fieldGoal', branch);
    checkEvents(fixture);
    const bad = branch.includes('fieldGoalGood') ? null : 0;
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: bad })] }));
  }
});

test('Two Point Conversion validates all offensive branches without possession changes', () => {
  const branches = documentedBranches('twoPointConversion');
  assert.equal(branches.length, 31);
  for (const branch of branches) {
    const fixture = makePlayCase('twoPointConversion', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('Onside Kick has its own possession and terminal recovery conventions', () => {
  const branches = documentedBranches('onsideKick');
  assert.equal(branches.length, 5);
  for (const branch of branches) {
    const fixture = makePlayCase('onsideKick', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('a sack requires an inbounds tackle rather than a touchdown or boundary ending', () => {
  const fixture = makePlayCase('pass', ['snap', 'dropback', 'sack', 'tackleOutbounds']);
  assert.throws(() => checkEvents(fixture));
});

test('every branch rejects unknown Event Names and missing required participants', () => {
  const types = ['kickoff', 'rush', 'pass', 'punt', 'extraPoint', 'fieldGoal', 'twoPointConversion', 'onsideKick'];
  for (const name of types) {
    const type = parsePlay({
      ...input,
      playType: name,
      driveNumber: ['kickoff', 'onsideKick'].includes(name) ? null : 1,
      playOrder: ['kickoff', 'onsideKick'].includes(name) ? null : 1,
    }).playType;
    for (const branch of documentedBranches(type)) {
      const fixture = makePlayCase(type, branch);
      for (const [index, event] of fixture.events.entries()) {
        const replace = (patch: object) =>
          fixture.events.map((e, i) => (i === index ? parseEvent({ ...e, ...patch }) : e));
        assert.throws(
          () => checkEvents({ ...fixture, events: replace({ eventName: 'notAFootballEvent' }) }),
          `${type}: ${branch.join(' → ')} at ${index}`,
        );
        if (event.mainPlayerId !== null)
          assert.throws(() => checkEvents({ ...fixture, events: replace({ mainPlayerId: null }) }));
        if (event.relatedPlayerId !== null)
          assert.throws(() =>
            checkEvents({ ...fixture, events: replace({ relatedPlayerId: null, relatedPlayerTeamId: null }) }),
          );
      }
    }
  }
});

test('defensive touchdown conversions and consecutive transitions do not allocate extra Drives', () => {
  const plays = [
    parsePlay({ ...input, playType: 'rush', driveNumber: 1, playOrder: 1 }),
    parsePlay({ ...input, playId: 2, playType: 'extraPoint', possessionTeamId: game.awayTeamId }),
    parsePlay({ ...input, playId: 3 }),
    parsePlay({ ...input, playId: 4, playType: 'rush', driveNumber: 2, playOrder: 1 }),
  ];
  const contexts = plays.map((p, i) => ({
    initialState: {
      gameId: game.gameId,
      playId: p.playId,
      gameStateSequence: p.playId,
      possessionTeamId: p.possessionTeamId,
      clockSecondsRemaining: 30,
    },
    possessionTeamIdAfterPlay: i === 0 ? game.awayTeamId : p.possessionTeamId,
    touchdownTeamId: i === 0 ? game.awayTeamId : null,
  }));
  checkPlays({ plays, contexts });
  assert.throws(() =>
    checkPlays({
      plays: plays.map(p => (p.playId === 2 ? parsePlay({ ...p, driveNumber: 1, playOrder: 2 }) : p)),
      contexts,
    }),
  );
  assert.throws(() =>
    checkPlays({ plays, contexts: contexts.map((c, i) => (i === 0 ? { ...c, touchdownTeamId: game.homeTeamId } : c)) }),
  );
  checkPlays({ plays: plays.slice(0, 3), contexts: contexts.slice(0, 3) });
});

test('worked Yard Gain values and optional fumble forcer survive the public boundary', () => {
  const fixture = makePlayCase('rush', [
    'snap',
    'handoff',
    'run',
    'fumble',
    'fumbleLost',
    'possessionChange',
    'fumbleReturn',
    'tackleInbounds',
  ]);
  assert.equal(fixture.plays[0].yardGain, -12);
  assert.equal(fixture.events.find(e => e.eventName === 'run')?.yardGain, 8);
  assert.equal(fixture.events.find(e => e.eventName === 'fumbleReturn')?.yardGain, 20);
  checkEvents(fixture);
  checkEvents({
    ...fixture,
    events: fixture.events.map(e =>
      e.eventName === 'fumble' ? parseEvent({ ...e, relatedPlayerId: 'pl1106', relatedPlayerTeamId: 'NE' }) : e,
    ),
  });
  const success = makePlayCase('onsideKick', ['onsideKick', 'onsideKickSuccessful', 'tackleInbounds']);
  const kicker = success.plays[0].mainPlayerId;
  checkEvents({
    ...success,
    plays: [parsePlay({ ...success.plays[0], relatedPlayerId: null, relatedPlayerTeamId: null })],
    events: success.events.map(e =>
      e.eventName === 'onsideKickSuccessful'
        ? parseEvent({ ...e, relatedPlayerId: kicker, relatedPlayerTeamId: 'CLE' })
        : e,
    ),
  });
});

test('supplied field position caps interception and punt touchback distance at the goal line', () => {
  const fixture = makePlayCase('pass', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]);
  assert.throws(() =>
    checkEvents({
      ...fixture,
      situations: [{ gameId: game.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 60 }],
      plays: [parsePlay({ ...fixture.plays[0], yardGain: 50 })],
      events: fixture.events.map(e => (e.eventName === 'interception' ? parseEvent({ ...e, yardGain: 70 }) : e)),
    }),
  );
  const punt = makePlayCase('punt', ['snap', 'punt', 'possessionChange', 'touchback']);
  assert.throws(() =>
    checkEvents({
      ...punt,
      situations: [{ gameId: game.gameId, playId: punt.plays[0].playId, initialYardsToGoal: 60 }],
      events: punt.events.map(e => (e.eventName === 'punt' ? parseEvent({ ...e, yardGain: 61 }) : e)),
    }),
  );
});
