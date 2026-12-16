import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEvent, parseGame, parsePlay, parsePlayer } from '../src/football-entities.ts';
import { checkEvents, checkPlays } from '../src/record-checks.ts';
import { opposingTeamOf } from '../src/rulebook/shared.ts';
import { documentedBranches, makePlayCase } from './support/play-cases.ts';

const game = parseGame({
  leagueId: 'TEST',
  scheduledGameId: 'gm0001',
  gameId: 'gm0001',
  seasonId: 'TEST',
  week: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
  periodSeconds: 900,
});
const input = {
  leagueId: game.leagueId,
  seasonId: game.seasonId,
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
        period: 'Q1' as const,
        clockRunStopStatus: 'stopped' as const,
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
    checkEvents({ ...fixture, games: [fixture.game], events: [parseEvent({ ...fixture.events[0], isPlayEnd: true })] }),
  );
});

test('every documented Kickoff branch validates its actual participants and ending', () => {
  const branches = documentedBranches('kickoff');
  assert.equal(branches.length, 6);
  for (const branch of branches) {
    const fixture = makePlayCase('kickoff', branch);
    checkEvents(fixture);
    const [kickoff, ...outcome] = fixture.events;
    const firstTouch = parseEvent({
      ...kickoff,
      eventId: Math.max(...fixture.events.map(event => event.eventId)) + 1,
      eventOrder: 2,
      eventName: 'kickFirstTouch',
      eventDetails: 'landingZone',
      eventYards: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      isPlayStart: false,
    });
    checkEvents({
      ...fixture,
      events: [kickoff, firstTouch, ...outcome.map(event => ({ ...event, eventOrder: event.eventOrder + 1 }))],
    });
  }
});

test('Rush supports bounded recovery branches and rejects wrong net Yard Gain', () => {
  const branches = documentedBranches('rush');
  assert.equal(branches.length, 16);
  for (const branch of branches) {
    const fixture = makePlayCase('rush', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 123 })] }));
  }
});

test('Pass validates all documented branches and preserves pre-Event possession', () => {
  const branches = documentedBranches('pass');
  assert.equal(branches.length, 10);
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
  assert.equal(branches.length, 9);
  for (const branch of branches) {
    const fixture = makePlayCase('punt', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('Rush, Pass, and Two Point Conversion snaps accept any same-Team OL, not only a C', () => {
  for (const type of ['rush', 'pass', 'twoPointConversion'] satisfies Array<'rush' | 'pass' | 'twoPointConversion'>) {
    const fixture = makePlayCase(type, documentedBranches(type)[0]);
    const snap = fixture.events[0];
    assert.equal(snap.eventName, 'snap');
    const snapper = fixture.players.find(player => player.playerId === snap.relatedPlayerId);
    assert.ok(snapper);
    for (const detailedPosition of ['LT', 'LG', 'C', 'RG', 'RT']) {
      const lineman = parsePlayer({ ...snapper, position: 'OL', detailedPosition, playerUnit: 'offense' });
      const players = fixture.players.map(player => (player.playerId === snapper.playerId ? lineman : player));
      assert.doesNotThrow(() => checkEvents({ ...fixture, players }), `${type}: ${detailedPosition}`);
    }
    const nonLineman = parsePlayer({ ...snapper, position: 'TE', detailedPosition: 'TE', playerUnit: 'offense' });
    const players = fixture.players.map(player => (player.playerId === snapper.playerId ? nonLineman : player));
    assert.throws(() => checkEvents({ ...fixture, players }), /Expected OL Player/, type);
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
  assert.equal(branches.length, 3);
  for (const branch of branches) {
    const fixture = makePlayCase('fieldGoal', branch);
    checkEvents(fixture);
    const bad = branch.includes('fieldGoalGood') ? null : 0;
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: bad })] }));
  }
});

test('Two Point Conversion validates all offensive branches without possession changes', () => {
  const branches = documentedBranches('twoPointConversion');
  assert.equal(branches.length, 15);
  for (const branch of branches) {
    const fixture = makePlayCase('twoPointConversion', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('Two Point Conversion rejects every fumble, whoever recovers it and however the attempt ends', () => {
  const openings = [
    ['snap', 'handoff', 'run'],
    ['snap', 'run'],
    ['snap', 'dropback', 'run'],
    ['snap', 'dropback', 'passComplete'],
    ['snap', 'dropback', 'sack'],
    ['snap', 'dropback'],
  ];
  const outcomes = [
    ['fumbleRecovered', 'tackleInbounds', 'twoPointConversionFailed'],
    ['fumbleLost', 'tackleInbounds', 'twoPointConversionFailed'],
    ['fumbleRecovered', 'twoPointConversionGood'],
  ];
  for (const opening of openings)
    for (const outcome of outcomes) {
      const fixture = makePlayCase('twoPointConversion', [...opening, 'fumble', ...outcome]);
      assert.throws(
        () => checkEvents(fixture),
        /cannot record a fumble/,
        [...opening, 'fumble', ...outcome].join(' → '),
      );
    }
});

test('Onside Kick has its own possession and terminal recovery conventions', () => {
  const branches = documentedBranches('onsideKick');
  assert.equal(branches.length, 4);
  for (const branch of branches) {
    const fixture = makePlayCase('onsideKick', branch);
    checkEvents(fixture);
    assert.throws(() => checkEvents({ ...fixture, plays: [parsePlay({ ...fixture.plays[0], yardGain: 0 })] }));
  }
});

test('a sack requires an inbounds tackle rather than a touchdown or boundary ending', () => {
  for (const ending of ['playerOutbounds', 'playerOutbounds(T)'])
    assert.throws(() => checkEvents(makePlayCase('pass', ['snap', 'dropback', 'sack', ending])), /Sack requires/);
});

test('a push out of bounds may name the opponent who forced it and credits that tackle', () => {
  const pushed = makePlayCase('rush', ['snap', 'handoff', 'run', 'playerOutbounds(T)']);
  const ending = pushed.events.at(-1);
  assert.ok(ending?.relatedPlayerId);
  assert.equal(ending.relatedPlayerTeamId, 'NE');
  checkEvents(pushed);
  const assisted = makePlayCase('rush', ['snap', 'handoff', 'run', 'tackleAssist', 'playerOutbounds(T)']);
  checkEvents(assisted);
  assert.throws(
    () => checkEvents(makePlayCase('rush', ['snap', 'handoff', 'run', 'tackleAssist', 'playerOutbounds'])),
    /Assist requires a named tackle/,
  );
  const ownTeam = pushed.players.find(p => p.teamId === 'CLE' && p.playerId !== ending.mainPlayerId);
  assert.ok(ownTeam);
  assert.throws(() =>
    checkEvents({
      ...pushed,
      events: pushed.events.map(e =>
        e === ending ? parseEvent({ ...e, relatedPlayerId: ownTeam.playerId, relatedPlayerTeamId: 'CLE' }) : e,
      ),
    }),
  );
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
      period: 'Q1' as const,
      clockRunStopStatus: 'stopped' as const,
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
  assert.equal(fixture.events.find(e => e.eventName === 'run')?.eventYards, 8);
  assert.equal(fixture.events.find(e => e.eventName === 'fumbleReturn')?.eventYards, 20);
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
      events: fixture.events.map(e => (e.eventName === 'interception' ? parseEvent({ ...e, eventYards: 70 }) : e)),
    }),
  );
  const punt = makePlayCase('punt', ['snap', 'punt', 'possessionChange', 'touchback']);
  assert.throws(() =>
    checkEvents({
      ...punt,
      situations: [{ gameId: game.gameId, playId: punt.plays[0].playId, initialYardsToGoal: 60 }],
      events: punt.events.map(e => (e.eventName === 'punt' ? parseEvent({ ...e, eventYards: 61 }) : e)),
    }),
  );
});

test('a blocked punt or Field Goal gives the ball away at the kicker depth, never behind the 1-yard line', () => {
  const cases = [
    { type: 'punt', kick: 'punt', branch: ['snap', 'punt', 'puntBlocked', 'possessionChange'], depth: 15 },
    {
      type: 'fieldGoal',
      kick: 'fieldGoalKick',
      branch: ['snap', 'fieldGoalKick', 'fieldGoalBlocked', 'possessionChange'],
      depth: 8,
    },
  ] as const;
  for (const { type, kick, branch, depth } of cases) {
    const fixture = makePlayCase(type, branch);
    const at = (initialYardsToGoal: number | null, eventYards: number) => ({
      ...fixture,
      situations:
        initialYardsToGoal === null
          ? []
          : [{ gameId: game.gameId, playId: fixture.plays[0].playId, initialYardsToGoal }],
      events: fixture.events.map(e => (e.eventName === kick ? parseEvent({ ...e, eventYards }) : e)),
    });
    checkEvents(at(60, -depth));
    if (type === 'fieldGoal') checkEvents(at(60, -7));
    assert.throws(() => checkEvents(at(60, type === 'fieldGoal' ? -6 : -14)), /yards behind the line/);
    // From the kicking Team's 10 (90 to goal), the 1-yard line is 9 yards back; for an 8-yard depth it is not reached.
    checkEvents(at(90, -Math.min(depth, 9)));
    assert.throws(() => checkEvents(at(90, -depth - 1)), /yards behind the line/);
    if (depth > 9) assert.throws(() => checkEvents(at(90, -depth)), /yards behind the line/);
    // Without field position, any spot from the full depth through the line is accepted.
    checkEvents(at(null, -3));
    assert.throws(() => checkEvents(at(null, 1)), /yards behind the line/);
    assert.throws(() => checkEvents(at(null, -depth - 1)), /yards behind the line/);
  }
});

test('a block allows no recovery, out-of-bounds outcome, or return before or after its possession change', () => {
  for (const [type, kick] of [
    ['punt', 'punt'],
    ['fieldGoal', 'fieldGoalKick'],
  ] as const) {
    const fixture = makePlayCase(type, [
      'snap',
      kick,
      `${kick === 'punt' ? 'punt' : 'fieldGoal'}Blocked`,
      'possessionChange',
    ]);
    const prefix = kick === 'punt' ? 'punt' : 'fieldGoal';
    for (const replacement of [`${prefix}Recovered`, `${prefix}Lost`, `${prefix}Outbounds`])
      assert.throws(
        () =>
          checkEvents({
            ...fixture,
            events: fixture.events.map(e =>
              e.eventName === 'possessionChange' ? parseEvent({ ...e, eventName: replacement }) : e,
            ),
          }),
        /Expected possessionChange/,
        replacement,
      );
    const change = fixture.events.at(-1);
    assert.ok(change);
    const returned = parseEvent({
      ...change,
      eventId: change.eventId - 1,
      eventOrder: change.eventOrder + 1,
      eventName: `${prefix}Return`,
      possessionTeamId: game.awayTeamId,
      mainPlayerId: change.relatedPlayerId,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
      eventYards: 0,
      isPlayEnd: true,
    });
    assert.throws(
      () =>
        checkEvents({
          ...fixture,
          events: [...fixture.events.slice(0, -1), parseEvent({ ...change, isPlayEnd: false }), returned],
        }),
      /Unexpected trailing Event/,
    );
  }
});

test('incomplete depth is optional signed Event Yards, never net Play movement', () => {
  for (const type of ['pass', 'twoPointConversion'] as const) {
    const fixture = makePlayCase(type, [
      'snap',
      'dropback',
      'passIncomplete',
      ...(type === 'twoPointConversion' ? ['twoPointConversionFailed'] : []),
    ]);
    for (const depth of [22, -3, 0, 75, null]) {
      checkEvents({
        ...fixture,
        events: fixture.events.map(e =>
          e.eventName === 'passIncomplete' ? parseEvent({ ...e, eventYards: depth }) : e,
        ),
      });
    }
    assert.throws(() => parseEvent({ ...fixture.events[2], eventYards: 1.5 }), TypeError);
  }
});

test('an optional assist precedes any named tackle, including sacks, returns, and conversions', () => {
  for (const type of ['kickoff', 'rush', 'pass', 'punt', 'fieldGoal', 'twoPointConversion', 'onsideKick'] as const) {
    for (const branch of documentedBranches(type)) {
      const fixture = makePlayCase(type, branch);
      const tackleIndex = fixture.events.findIndex(e => e.eventName === 'tackleInbounds' && e.mainPlayerId !== null);
      if (tackleIndex < 0) continue;
      const tackle = fixture.events[tackleIndex];
      const assistant = fixture.players.find(
        p => p.teamId === tackle.relatedPlayerTeamId && p.playerId !== tackle.relatedPlayerId,
      );
      assert.ok(assistant);
      const assist = parseEvent({
        ...tackle,
        eventId: 500,
        eventName: 'tackleAssist',
        relatedPlayerId: assistant.playerId,
        isPlayStart: false,
        isPlayEnd: false,
      });
      const events = [...fixture.events.slice(0, tackleIndex), assist, ...fixture.events.slice(tackleIndex)].map(
        (e, i) => parseEvent({ ...e, eventOrder: i + 1 }),
      );
      checkEvents({ ...fixture, events });
      for (const patch of [{ relatedPlayerId: tackle.relatedPlayerId }, { mainPlayerId: null }, { eventYards: 0 }]) {
        assert.throws(() =>
          checkEvents({
            ...fixture,
            events: events.map(e => (e.eventId === 500 ? parseEvent({ ...e, ...patch }) : e)),
          }),
        );
      }
      assert.throws(() =>
        checkEvents({
          ...fixture,
          events: [
            ...events.slice(0, tackleIndex),
            parseEvent({ ...assist, eventId: 501 }),
            ...events.slice(tackleIndex),
          ].map((e, i) => parseEvent({ ...e, eventOrder: i + 1 })),
        }),
      );
    }
  }
});

test('assists cannot precede playerless recovery tackles or non-tackle endings', () => {
  for (const branch of [
    ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    ['snap', 'run', 'playerOutbounds'],
  ]) {
    const fixture = makePlayCase('rush', branch);
    const last = fixture.events.at(-1);
    assert.ok(last);
    const assist = parseEvent({ ...last, eventId: 500, eventName: 'tackleAssist', isPlayEnd: false });
    assert.throws(() =>
      checkEvents({
        ...fixture,
        events: [...fixture.events.slice(0, -1), assist, last].map((e, i) => parseEvent({ ...e, eventOrder: i + 1 })),
      }),
    );
  }
});

test('kneel loses exactly one or two yards and cannot reach the offense own goal line', () => {
  const fixture = makePlayCase('rush', ['snap', 'kneel']);
  for (const loss of [-1, -2]) {
    const changed = {
      ...fixture,
      plays: [parsePlay({ ...fixture.plays[0], yardGain: loss })],
      events: fixture.events.map(e => (e.eventName === 'kneel' ? parseEvent({ ...e, eventYards: loss }) : e)),
    };
    checkEvents(changed);
    assert.throws(() =>
      checkEvents({
        ...changed,
        situations: [{ gameId: game.gameId, playId: changed.plays[0].playId, initialYardsToGoal: 100 + loss }],
      }),
    );
  }
  for (const loss of [0, -3, 1, null]) {
    assert.throws(() =>
      checkEvents({
        ...fixture,
        events: fixture.events.map(e => (e.eventName === 'kneel' ? parseEvent({ ...e, eventYards: loss }) : e)),
      }),
    );
  }
});

test('direct dropback fumble loss and own recovery advance contribute once to Play movement', () => {
  const fixture = makePlayCase('pass', ['snap', 'dropback', 'fumble', 'fumbleRecovered', 'tackleInbounds']);
  const changed = {
    ...fixture,
    plays: [parsePlay({ ...fixture.plays[0], yardGain: 1 })],
    events: fixture.events.map(e => {
      if (e.eventName === 'fumble') return parseEvent({ ...e, eventYards: -8 });
      if (e.eventName === 'fumbleRecovered') return parseEvent({ ...e, eventYards: 9 });
      if (e.eventName === 'tackleInbounds')
        return parseEvent({ ...e, mainPlayerId: 'pl1001', relatedPlayerId: 'pl1106', relatedPlayerTeamId: 'NE' });
      return e;
    }),
  };
  checkEvents(changed);
  for (const loss of [-10, -2])
    checkEvents({
      ...changed,
      plays: [parsePlay({ ...changed.plays[0], yardGain: loss + 9 })],
      events: changed.events.map(e => (e.eventName === 'fumble' ? parseEvent({ ...e, eventYards: loss }) : e)),
    });
  for (const loss of [-11, -1, 0, null])
    assert.throws(() =>
      checkEvents({
        ...changed,
        events: changed.events.map(e => (e.eventName === 'fumble' ? parseEvent({ ...e, eventYards: loss }) : e)),
      }),
    );
});

test('worked model adjustments preserve movement, scoring, and special-team summaries', async () => {
  const { modelAdjustmentCases } = await import('./support/model-adjustment-cases.ts');
  for (const example of modelAdjustmentCases) {
    const fixture = makePlayCase(example.playType, example.branch, example.caseOptions);
    assert.equal(fixture.plays[0].yardGain, example.expectedGain);
    checkEvents({
      ...fixture,
      situations: [
        {
          gameId: game.gameId,
          playId: fixture.plays[0].playId,
          initialYardsToGoal: example.playType === 'twoPointConversion' ? 2 : 60,
        },
      ],
    });
  }
});

test('recovery distance rejects missing, excessive, and incorrectly scored movement', () => {
  const fixture = makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds'], {
    namedRecoveryTackles: true,
  });
  for (const yards of [null, 52, 53]) {
    assert.throws(() =>
      checkEvents({
        ...fixture,
        plays: [parsePlay({ ...fixture.plays[0], yardGain: 8 + (yards ?? 0) })],
        events: fixture.events.map(e =>
          e.eventName === 'fumbleRecovered' ? parseEvent({ ...e, eventYards: yards }) : e,
        ),
        situations: [{ gameId: game.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 60 }],
      }),
    );
  }
  for (const yards of [0, 51, 53]) {
    const scored = makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered', 'touchdown'], {
      eventYards: { 3: yards },
    });
    assert.throws(() =>
      checkEvents({
        ...scored,
        situations: [{ gameId: game.gameId, playId: scored.plays[0].playId, initialYardsToGoal: 60 }],
      }),
    );
  }
});

test('recovery advances retain excluded safety, third-fumble, and opponent-return branches', () => {
  const invalid = [
    makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds', 'safety'], {
      namedRecoveryTackles: true,
    }),
    makePlayCase('rush', [
      'snap',
      'run',
      'fumble',
      'fumbleRecovered',
      'fumble',
      'fumbleRecovered',
      'fumble',
      'fumbleRecovered',
      'tackleInbounds',
    ]),
    makePlayCase('rush', [
      'snap',
      'run',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'tackleInbounds',
    ]),
    makePlayCase('punt', [
      'snap',
      'punt',
      'possessionChange',
      'puntReturn',
      'fumble',
      'fumbleLost',
      'possessionChange',
      'fumbleReturn',
      'tackleInbounds',
    ]),
    makePlayCase('twoPointConversion', [
      'snap',
      'run',
      'fumble',
      'fumbleLost',
      'fumbleReturn',
      'twoPointConversionGood',
    ]),
  ];
  for (const fixture of invalid) assert.throws(() => checkEvents(fixture));
});

test('Rulebook field-position awards need not equal recorded recovery movement', async () => {
  const { buildPlayTypeGameFixture, completeFixture } = await import('./support/game-fixtures.ts');
  const fixture = buildPlayTypeGameFixture({
    game,
    playType: 'pass',
    branch: ['snap', 'dropback', 'fumble', 'fumbleRecovered', 'tackleInbounds'],
    caseOptions: { eventYards: { 2: -8, 3: 9 }, namedRecoveryTackles: true },
  });
  assert.equal(fixture.plays[0].yardGain, 1);
  // The provided final position differs from a one-yard gain. Adjudication owns this award.
  assert.equal(fixture.states.at(-1)?.yardsToGoal, 80);
  completeFixture(fixture);
});

test('either specialist can perform every kicking action without changing snap roles', () => {
  for (const type of ['punt', 'fieldGoal', 'extraPoint', 'kickoff', 'onsideKick'] as const) {
    const fixture = makePlayCase(type, documentedBranches(type)[0]);
    const kick = fixture.events.find(e =>
      ['punt', 'fieldGoalKick', 'extraPointKick', 'kickoff', 'onsideKick'].includes(e.eventName),
    );
    assert.ok(kick);
    const kickerId = kick.mainPlayerId ?? kick.relatedPlayerId;
    for (const detailedPosition of ['K', 'P']) {
      checkEvents({
        ...fixture,
        players: fixture.players.map(p =>
          p.playerId === kickerId ? parsePlayer({ ...p, position: 'K', detailedPosition, playerUnit: 'kicking' }) : p,
        ),
      });
    }
    assert.throws(() =>
      checkEvents({
        ...fixture,
        players: fixture.players.map(p =>
          p.playerId === kickerId
            ? parsePlayer({ ...p, position: 'QB', detailedPosition: 'QB', playerUnit: 'offense' })
            : p,
        ),
      }),
    );
    assert.throws(() =>
      checkEvents({
        ...fixture,
        players: fixture.players.map(p =>
          p.playerId === kickerId ? parsePlayer({ ...p, teamId: opposingTeamOf(game, p.teamId) }) : p,
        ),
      }),
    );
    if (type === 'punt')
      assert.throws(() =>
        checkEvents({
          ...fixture,
          events: fixture.events.map(e => (e.eventName === 'snap' ? parseEvent({ ...e, mainPlayerId: 'pl1005' }) : e)),
        }),
      );
  }
});

test('own recovery can lose yards after securing the ball without changing its participants', () => {
  for (const ending of ['tackleInbounds', 'playerOutbounds(T)', 'playerOutbounds']) {
    const fixture = makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered', ending], {
      eventYards: { 3: -3 },
      namedRecoveryTackles: true,
    });
    assert.equal(fixture.plays[0].yardGain, 5);
    const recovery = fixture.events[3];
    assert.equal(recovery.mainPlayerId, null);
    assert.equal(recovery.relatedPlayerId, 'pl1001');
    checkEvents(fixture);
  }
});

test('backward recovery movement retains own-goal bounds for either Team', () => {
  for (const type of ['rush', 'pass'] as const) {
    const sequence =
      type === 'rush'
        ? ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds']
        : [
            'snap',
            'dropback',
            'interception',
            'possessionChange',
            'interceptionReturn',
            'fumble',
            'fumbleRecovered',
            'tackleInbounds',
          ];
    const recoveryIndex = type === 'rush' ? 3 : 6;
    const lossToOwnGoal = type === 'rush' ? -48 : -65;
    for (const yards of [lossToOwnGoal + 1, lossToOwnGoal, lossToOwnGoal - 1]) {
      const fixture = makePlayCase(type, sequence, {
        eventYards: { [recoveryIndex]: yards },
        namedRecoveryTackles: true,
      });
      const check = () =>
        checkEvents({
          ...fixture,
          situations: [{ gameId: game.gameId, playId: fixture.plays[0].playId, initialYardsToGoal: 60 }],
        });
      if (yards > lossToOwnGoal) check();
      else assert.throws(check, /safeties/);
    }
  }
});

test('signed recovery movement still requires a distance, named negative ending, and at most two fumbles', () => {
  const sequence = ['snap', 'run', 'fumble', 'fumbleRecovered', 'tackleInbounds'];
  const fixture = makePlayCase('rush', sequence, { eventYards: { 3: -3 }, namedRecoveryTackles: true });
  assert.throws(() => parseEvent({ ...fixture.events[3], eventYards: -1.5 }), TypeError);
  assert.throws(() =>
    checkEvents({
      ...fixture,
      events: fixture.events.map(e => (e.eventName === 'fumbleRecovered' ? parseEvent({ ...e, eventYards: null }) : e)),
    }),
  );
  assert.throws(() => checkEvents(makePlayCase('rush', sequence, { eventYards: { 3: -3 } })));
  assert.throws(() =>
    checkEvents(makePlayCase('rush', [...sequence, 'safety'], { eventYards: { 3: -3 }, namedRecoveryTackles: true })),
  );
  const third = makePlayCase(
    'rush',
    [
      'snap',
      'run',
      'fumble',
      'fumbleRecovered',
      'fumble',
      'fumbleRecovered',
      'fumble',
      'fumbleRecovered',
      'tackleInbounds',
    ],
    { eventYards: { 3: -1, 5: -1, 7: -1 }, namedRecoveryTackles: true },
  );
  assert.throws(() => checkEvents(third), /two fumbles/);
});

test('backward own-recovery movement cannot directly score by cancelling an earlier overshoot', () => {
  const initialYardsToGoal = 60;
  const fixture = makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered', 'touchdown'], {
    eventYards: { 1: initialYardsToGoal + 3, 3: -3 },
  });
  assert.throws(() => checkEvents(fixture), /Backward recovery movement/);
  assert.throws(
    () =>
      checkEvents({
        ...fixture,
        situations: [{ gameId: game.gameId, playId: fixture.plays[0].playId, initialYardsToGoal }],
      }),
    /Backward recovery movement/,
  );
});
