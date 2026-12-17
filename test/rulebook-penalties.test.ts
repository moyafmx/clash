import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasAttachedEnforcement } from '../src/event-interpretation.ts';
import { type Event, type Play, parseEvent, parseGameState } from '../src/football-entities.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { foulNames } from '../src/penalties.ts';
import { checkEvents } from '../src/record-checks.ts';
import { parsePlayRow } from '../src/rows.ts';
import { createRulebook, type RulebookResult } from '../src/rulebook.ts';
import { dbTest } from './support/db-test.ts';
import {
  buildKickoffTouchbackFixture,
  buildUntimedConversionFixture,
  fixtureSidelineStats,
} from './support/game-fixtures.ts';
import { caseGame, casePlayers, makePlayCase } from './support/play-cases.ts';
import { checkStatsRoundTrips, type RoundTripCase, withStoredGame } from './support/stored-game.ts';

const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
const rulebook = createRulebook({ game: caseGame, toss: () => 'home' });
type Input = Parameters<typeof rulebook.adjudicatePlay>[0];
type InitialState = Input['initialState'];
// CLE has second and 6 at its own 40 (60 Yards To Goal) in Q2 with 10:00 left, on its fifth Drive.
const state: InitialState = {
  ...rulebook.openingSetup.initialState,
  down: 2,
  yardsToDown: 6,
  yardsToGoal: 60,
  period: 'Q2',
  clockSecondsRemaining: 600,
  clockRunStopStatus: 'running',
};
const drive = { lastDriveNumber: 5, active: { possessionTeamId: home, lastPlayOrder: 3 } };
const offenseFouler = 'pl1002';
const defenseFouler = 'pl1103';

type Piece =
  | Event
  | { penalty: 'flag'; foul: string; by: 'offense' | 'defense'; team?: string; spot?: number }
  | PenaltyOutcome;
type PenaltyOutcome = {
  penalty: 'penaltyAccepted' | 'penaltyDeclined' | 'penaltiesOffset';
  spot?: string;
  yards?: number;
  team?: string;
};

/** Ordered action Events with flags and outcomes inserted, numbered as one supplied action. */
function action(pieces: readonly Piece[]): Event[] {
  const template =
    pieces.find((piece): piece is Event => 'eventId' in piece) ??
    makePlayCase('rush', ['snap', 'run', 'tackleInbounds']).events[0];
  let lastTeam = template.possessionTeamId;
  return pieces.map((piece, index) => {
    const order = {
      eventId: 100 + index,
      eventOrder: index + 1,
      isPlayStart: index === 0,
      isPlayEnd: index === pieces.length - 1,
    };
    if ('eventId' in piece) {
      lastTeam =
        piece.eventName === 'possessionChange' && piece.isRecorded
          ? piece.possessionTeamId === home
            ? away
            : home
          : piece.possessionTeamId;
      return parseEvent({ ...piece, ...order });
    }
    const team = piece.team ?? (piece.penalty === 'flag' ? lastTeam : lastTeam);
    const base = {
      ...template,
      ...order,
      possessionTeamId: team,
      eventName: piece.penalty,
      isRecorded: true,
      eventYards: null,
      eventDetails: null,
      mainPlayerId: null,
      relatedPlayerId: null,
      relatedPlayerTeamId: null,
    };
    if (piece.penalty === 'flag') {
      const offense = piece.by === 'offense';
      const unnamed = piece.foul.startsWith('offensive') || piece.foul.startsWith('defensive');
      return parseEvent({
        ...base,
        eventDetails: piece.foul,
        eventYards: piece.spot ?? null,
        // A home fouler is pl1002 and an away fouler pl1103, whichever side has the ball.
        mainPlayerId: !unnamed && offense ? (team === home ? offenseFouler : defenseFouler) : null,
        relatedPlayerId: !unnamed && !offense ? (team === home ? defenseFouler : offenseFouler) : null,
        relatedPlayerTeamId: !unnamed && !offense ? (team === home ? away : home) : null,
      });
    }
    return parseEvent({ ...base, eventDetails: piece.spot ?? null, eventYards: piece.yards ?? null });
  });
}

const cancel = (events: readonly Event[]) => events.map(event => parseEvent({ ...event, isRecorded: false }));
const flag = (foul: string, by: 'offense' | 'defense', team?: string, spot?: number) =>
  ({ penalty: 'flag', foul, by, ...(team ? { team } : {}), ...(spot === undefined ? {} : { spot }) }) as const;
const accept = (yards: number, spot = 'scrimmage', team?: string) =>
  ({ penalty: 'penaltyAccepted', spot, yards, ...(team ? { team } : {}) }) as const;
const decline = { penalty: 'penaltyDeclined' } as const;
const offsetting = { penalty: 'penaltiesOffset' } as const;
const run = (branch = ['snap', 'run', 'tackleInbounds'], options = {}) => makePlayCase('rush', branch, options).events;

function adjudicate(events: readonly Event[], overrides: Partial<Input> = {}, initialState = state): RulebookResult {
  return rulebook.adjudicatePlay({
    initialState,
    events,
    lastUsedPlayId: 50,
    startingPlayType: 'rush',
    elapsedClockSeconds: 0,
    driveContext: drive,
    ...overrides,
  } as Input);
}

function validate(result: { plays: readonly Play[]; events: readonly Event[] }, initialYardsToGoal?: number[]) {
  // Optional Play situations, as Game-record validation supplies them: each Play's starting and ending Yards To Goal.
  const situations = initialYardsToGoal?.map((yards, index) => ({
    gameId: caseGame.gameId,
    playId: result.plays[index]?.playId ?? (0 as Play['playId']),
    initialYardsToGoal: yards,
    endingYardsToGoal: initialYardsToGoal[index + 1],
  }));
  checkEvents({
    games: [caseGame],
    players: casePlayers,
    plays: result.plays,
    events: result.events,
    ...(situations ? { situations } : {}),
  });
}

const series = (result: RulebookResult) => {
  const { possessionTeamId, down, yardsToDown, yardsToGoal, clockSecondsRemaining, clockRunStopStatus } =
    result.resultingState;
  return { possessionTeamId, down, yardsToDown, yardsToGoal, clockSecondsRemaining, clockRunStopStatus };
};
const at = (down: number, yardsToDown: number, yardsToGoal: number, clock = 600, possessionTeamId = home) => ({
  possessionTeamId,
  down,
  yardsToDown,
  yardsToGoal,
  clockSecondsRemaining: clock,
  clockRunStopStatus: 'stopped',
});

test('a foul before the snap is one untimed Penalty Play in the Drive (14-1-2-Items 1, 5, 7)', () => {
  // False start, 7-4-2: Team A loses five and keeps its Down.
  const falseStart = adjudicate(action([flag('falseStart', 'offense'), accept(-5)]));
  assert.deepEqual(
    falseStart.plays.map(p => [
      p.playType,
      p.driveNumber,
      p.playOrder,
      p.mainPlayerId,
      p.yardGain,
      p.playDurationSeconds,
    ]),
    [['penalty', 5, 4, offenseFouler, -5, 0]],
  );
  assert.deepEqual(series(falseStart), at(2, 11, 65));
  validate(falseStart);

  // Neutral zone infraction is an Item 5 exception: the Down stays unless the five yards reach the line to gain.
  assert.deepEqual(series(adjudicate(action([flag('neutralZoneInfraction', 'defense'), accept(5)]))), at(2, 1, 55));
  const reaches = adjudicate(action([flag('offsides', 'defense'), accept(5)]), {}, { ...state, yardsToDown: 4 });
  assert.deepEqual(series(reaches), at(1, 10, 55));
  validate(reaches);

  // An unnamed Team foul identifies its side and leaves the Play's Players empty.
  const delay = adjudicate(action([flag('offensiveDelayOfGame', 'offense'), accept(-5)]));
  assert.deepEqual([delay.plays[0]?.mainPlayerId, delay.plays[0]?.relatedPlayerId], [null, null]);
  assert.deepEqual(series(delay), at(2, 11, 65));
  validate(delay);
  assert.throws(
    () => adjudicate(action([flag('falseStart', 'offense'), accept(-5)]), { elapsedClockSeconds: 3 }),
    /before the snap takes no Game Clock time/,
  );
});

test('an accepted foul that cancels the action replays from the previous spot and stops the Clock', () => {
  const [snap, carry, tackle] = cancel(run());
  assert.ok(snap && carry && tackle);
  for (const [foul, by, yards, expected] of [
    // Defensive holding, 12-1-5: five yards and an automatic first down.
    ['holding', 'defense', 5, at(1, 10, 55, 594)],
    // Defensive pass interference, 8-5-4: first down at the spot of the foul.
    ['passInterference', 'defense', 25, at(1, 10, 35, 594)],
    // Roughing the passer, 12-2-11: fifteen yards and an automatic first down.
    ['roughingThePasser', 'defense', 15, at(1, 10, 45, 594)],
    // Offensive holding, 12-1-3: ten yards, Down replayed.
    ['holding', 'offense', -10, at(2, 16, 70, 594)],
    // Ineligible receiver downfield, 7-5-5: five yards, Down replayed.
    ['ineligibleReceiverDownfield', 'offense', -5, at(2, 11, 65, 594)],
    // Illegal touching of a forward pass, 8-1-8(a): five yards at the previous spot.
    ['illegalTouching', 'offense', -5, at(2, 11, 65, 594)],
  ] as const) {
    const result = adjudicate(action([snap, carry, flag(foul, by), tackle, accept(yards)]), { elapsedClockSeconds: 6 });
    assert.deepEqual(
      result.plays.map(p => [p.playType, p.yardGain, p.playDurationSeconds, p.clockRunStopAfterPlay]),
      [['penalty', yards, 6, 'stopped']],
    );
    assert.deepEqual(series(result), expected, `${foul} by ${by}`);
    assert.equal(
      result.events.filter(event => !event.isRecorded).length,
      3,
      'the cancelled history stays in the Penalty Play',
    );
    validate(result);
  }
});

test('a cancelled touchdown awards nothing and the goal-to-go Down replays from the previous spot', () => {
  const touchdown = cancel(run(['snap', 'run', 'touchdown'], { eventYards: { 1: 8 } }));
  const goalToGo: InitialState = { ...state, down: 3, yardsToDown: 8, yardsToGoal: 8 };
  const result = adjudicate(
    action([...touchdown.slice(0, 2), flag('holding', 'offense'), touchdown[2] as Event, accept(-4)]),
    { elapsedClockSeconds: 5 },
    goalToGo,
  );
  // 14-2-1: half the distance to the goal from the 8 is 4 yards.
  assert.deepEqual(series(result), at(3, 12, 12, 595));
  assert.deepEqual([result.resultingState.homeScore, result.resultingState.awayScore], [0, 0]);
  validate(result);
});

test('offsetting fouls replay the Down with both foulers named (14-1-2-Item 8)', () => {
  const [snap, carry, tackle] = cancel(run());
  assert.ok(snap && carry && tackle);
  const result = adjudicate(
    action([snap, flag('falseStart', 'offense'), carry, flag('faceMask', 'defense'), tackle, offsetting]),
    {
      elapsedClockSeconds: 6,
    },
  );
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.mainPlayerId, p.relatedPlayerId, p.yardGain]),
    [['penalty', offenseFouler, defenseFouler, 0]],
  );
  assert.deepEqual(series(result), at(2, 6, 60, 594));
  validate(result);
  // Offsetting needs both flags.
  assert.throws(
    () => adjudicate(action([snap, carry, tackle, offsetting]), { elapsedClockSeconds: 6 }),
    /penalty outcome/,
  );
});

test('a declined foul keeps the action, its Play Type, and its Clock', () => {
  const [snap, carry, tackle] = run();
  assert.ok(snap && carry && tackle);
  const result = adjudicate(action([snap, carry, flag('holding', 'offense'), tackle, decline]), {
    elapsedClockSeconds: 6,
  });
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.yardGain, p.clockRunStopAfterPlay]),
    [['rush', 8, 'running']],
  );
  assert.deepEqual(
    result.events.map(event => event.eventName),
    ['snap', 'run', 'flag', 'tackleInbounds', 'penaltyDeclined'],
  );
  assert.deepEqual(series(result), { ...at(1, 10, 52, 594), clockRunStopStatus: 'running' });
  validate(result);
});

test('a decline and an acceptance associate the acceptance with the flag its yards penalize', () => {
  const [snap, carry, tackle] = cancel(run());
  assert.ok(snap && carry && tackle);
  // Offensive holding is declined; the defensive face mask is accepted for 15 and an automatic first down (12-2-15).
  const result = adjudicate(
    action([snap, flag('holding', 'offense'), carry, flag('faceMask', 'defense'), tackle, decline, accept(15)]),
    { elapsedClockSeconds: 6 },
  );
  assert.deepEqual([result.plays[0]?.mainPlayerId, result.plays[0]?.relatedPlayerId], [null, defenseFouler]);
  assert.deepEqual(series(result), at(1, 10, 45, 594));
  validate(result);

  // Two defensive flags both fit a 5-yard acceptance: the caller identifies the accepted one.
  const pieces = action([
    snap,
    flag('offsides', 'defense'),
    carry,
    flag('holding', 'defense'),
    tackle,
    decline,
    accept(5),
  ]);
  assert.throws(() => adjudicate(pieces, { elapsedClockSeconds: 6 }), /identify the accepted flag/);
  assert.deepEqual(series(adjudicate(pieces, { elapsedClockSeconds: 6, acceptedFlagIndex: 1 })), at(2, 1, 55, 594));
  assert.deepEqual(series(adjudicate(pieces, { elapsedClockSeconds: 6, acceptedFlagIndex: 3 })), at(1, 10, 55, 594));
});

test('tack-on enforcement after a run that stands is a separate untimed Penalty Play in the Drive', () => {
  const events = run();
  // Unnecessary roughness by the defense after the 8-yard run: first and 10 from the end of the run (12-2-1).
  const defense = adjudicate(action([...events, flag('unnecessaryRoughness', 'defense'), accept(15, 'tackOn')]), {
    elapsedClockSeconds: 6,
  });
  assert.deepEqual(
    defense.plays.map(p => [p.playId, p.playType, p.driveNumber, p.playOrder, p.yardGain, p.playDurationSeconds]),
    [
      [51, 'rush', 5, 4, 8, 6],
      [52, 'penalty', 5, 5, 15, 0],
    ],
  );
  assert.deepEqual(
    defense.events.filter(event => event.playId === 52).map(event => event.eventName),
    ['flag', 'penaltyAccepted'],
  );
  assert.deepEqual(series(defense), at(1, 10, 37, 594));
  validate(defense);

  // Unsportsmanlike conduct by the offense after a 3-yard run: the Down counts and the line to gain stays (12-3-1).
  const short = run(['snap', 'run', 'tackleInbounds'], { eventYards: { 1: 3 } });
  const offense = adjudicate(action([...short, flag('unsportsmanlikeConduct', 'offense'), accept(-15, 'tackOn')]), {
    elapsedClockSeconds: 5,
  });
  assert.deepEqual(series(offense), at(3, 18, 72, 595));
  validate(offense);
});

test('enforcement after a change of possession gives the Team holding the ball first and 10 outside any Drive', () => {
  const { events } = makePlayCase('interception', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]);
  // NE returns the interception; CLE then commits unnecessary roughness, enforced from the end of the return (14-1-2-Item 6).
  const result = adjudicate(
    action([...events, flag('unnecessaryRoughness', 'defense', away), accept(15, 'tackOn', away)]),
    { startingPlayType: 'pass', elapsedClockSeconds: 7 },
  );
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber]),
    [
      ['interception', home, 5],
      ['penalty', away, null],
    ],
  );
  assert.equal(result.resultingState.possessionTeamId, away);
  assert.equal(result.resultingState.down, 1);
  validate(result);
});

test('a foul before a free kick replays the kick from the enforced spot', () => {
  // NE is offside on its Kickoff from its 35; CLE accepts five, and NE re-kicks from its 30 (6-1-3).
  const kickState = { ...rulebook.openingSetup.initialState, period: 'Q2' as const, clockSecondsRemaining: 600 };
  const result = rulebook.adjudicatePlay({
    initialState: kickState,
    events: action([flag('offsides', 'defense', home), accept(5, 'scrimmage', home)]),
    lastUsedPlayId: 50,
    startingPlayType: 'kickoff',
    elapsedClockSeconds: 0,
  });
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber, p.relatedPlayerId]),
    [['penalty', home, null, defenseFouler]],
  );
  assert.deepEqual(
    [result.resultingState.possessionTeamId, result.resultingState.yardsToGoal, result.resultingState.down],
    [home, 30, null],
  );
  assert.deepEqual(result.allowedPlayTypes, new Set(['kickoff', 'onsideKick', 'clock']));
  assert.equal(result.nextPlaySetups?.get('onsideKick')?.yardsToGoal, 70);
  validate(result);
});

test('unsupported penalty situations are rejected with the rule that governs them', () => {
  const events = run();
  assert.throws(
    () => adjudicate(action([...events, flag('holding', 'defense'), accept(5)]), { elapsedClockSeconds: 6 }),
    /Previous-spot enforcement cancels the action/,
  );
  assert.throws(
    () =>
      adjudicate(action([...events, flag('holding', 'defense'), accept(5, 'spotFoul')]), { elapsedClockSeconds: 6 }),
    /spec Q9/,
  );
  const [snap, carry, tackle] = cancel(events);
  assert.ok(snap && carry && tackle);
  assert.throws(
    () =>
      adjudicate(
        action([snap, carry, flag('holding', 'offense'), tackle, accept(-10)]),
        { elapsedClockSeconds: 6 },
        {
          ...state,
          yardsToGoal: 95,
          yardsToDown: 6,
        },
      ),
    /crosses a goal line/,
  );
});

test('new and stored records reject enforcement yards that favor the fouling Team for the same reason', () => {
  const pieces = action([flag('falseStart', 'offense'), accept(5)]);
  const fault = /Enforcement yard direction disagrees with fouling Team/;
  assert.throws(() => adjudicate(pieces), fault);
  const good = adjudicate(action([flag('falseStart', 'offense'), accept(-5)]));
  const stored = good.events.map(event =>
    event.eventName === 'penaltyAccepted' ? parseEvent({ ...event, eventYards: 5 }) : event,
  );
  assert.throws(
    () =>
      checkEvents({
        games: [caseGame],
        players: casePlayers,
        plays: good.plays.map(play => ({ ...play, yardGain: 5 })),
        events: stored,
      }),
    fault,
  );
});

dbTest('a run with tack-on enforcement records, validates as a Game, and round-trips through DuckDB', async () => {
  const fixture = buildKickoffTouchbackFixture();
  const [kickoff, touchback] = fixture.events;
  assert.ok(kickoff && touchback);
  const opening = rulebook.adjudicatePlay({
    ...rulebook.openingSetup,
    startingPlayType: 'kickoff',
    elapsedClockSeconds: 0,
    events: [
      kickoff,
      {
        ...kickoff,
        eventId: 21,
        eventOrder: 2,
        eventName: 'kickFirstTouch',
        eventYards: null,
        relatedPlayerId: null,
        relatedPlayerTeamId: null,
        isPlayStart: false,
      },
      { ...touchback, eventOrder: 3 },
    ],
  });
  const tackOn = rulebook.adjudicatePlay({
    initialState: opening.resultingState,
    startingPlayType: 'rush',
    lastUsedPlayId: 1,
    elapsedClockSeconds: 6,
    driveContext: { lastDriveNumber: 0 },
    events: action([...run(), flag('unnecessaryRoughness', 'defense'), accept(15, 'tackOn')]),
  });
  assert.ok(tackOn.enforcementInitialState);
  // From CLE's 35 the run gains 8 (second and 2 at the 43); the 15-yard foul gives first and 10 at the NE 42.
  assert.deepEqual(
    [
      tackOn.enforcementInitialState.yardsToGoal,
      tackOn.enforcementInitialState.down,
      tackOn.resultingState.yardsToGoal,
    ],
    [57, 2, 42],
  );
  const plays = [...opening.plays, ...tackOn.plays];
  const events = [...opening.events, ...tackOn.events];
  const states = [
    ...fixture.states,
    parseGameState({ ...opening.resultingState, playId: 2, gameStateSequence: 2 }),
    parseGameState({ ...tackOn.enforcementInitialState, playId: 3, gameStateSequence: 3 }),
  ];
  checkEvents({ games: [caseGame], players: casePlayers, plays, events });
  const players = casePlayers;
  const records = { game: fixture.game, players, plays, events, states };
  await withStoredGame({ ...records, sidelineStats: fixtureSidelineStats(records), injuries: [] }, async db => {
    const rows = (await db.runAndReadAll('SELECT * FROM fact_plays ORDER BY play_id')).getRowObjectsJson();
    assert.deepEqual(rows.map(parsePlayRow), plays);
  });
});

test('every supported Foul Name, by each Team it can be called on, follows NFLRB 14-1-2 at both seams', () => {
  const [snap, carry, tackle] = cancel(run());
  assert.ok(snap && carry && tackle);
  // 14-1-2-Item 5: these Team B fouls keep the Down unless the distance reaches the line to gain.
  const keepsDown = new Set([
    'offsides',
    'neutralZoneInfraction',
    'delayOfGame',
    'defensiveDelayOfGame',
    'illegalSubstitution',
    'tooManyMenOnField',
    'defensiveTooManyMenOnField',
  ]);
  for (const [foul, side] of Object.entries(foulNames)) {
    for (const by of side === 'player' ? (['offense', 'defense'] as const) : [side]) {
      const yards = by === 'offense' ? -5 : 5;
      const result = adjudicate(action([snap, carry, flag(foul, by), tackle, accept(yards)]), {
        elapsedClockSeconds: 6,
      });
      // Item 1: Team A keeps its Down. Item 5: Team B gives first and 10 unless excepted.
      const expected =
        by === 'offense' ? at(2, 11, 65, 594) : keepsDown.has(foul) ? at(2, 1, 55, 594) : at(1, 10, 55, 594);
      assert.deepEqual(series(result), expected, `${foul} by ${by}`);
      validate(result);
    }
  }
});

test('a Team A foul during a down that stands repeats that Down unless the ball reaches the line to gain', () => {
  // Third and 13 at the 77: a 19-yard completion, with offensive unsportsmanlike conduct during the down enforced
  // 15 yards from the succeeding spot (12-3-1). The ball at the 73 is behind the line to gain at the 64 (14-1-2-Item 1).
  const [snap, dropback, complete, tackle] = makePlayCase(
    'pass',
    ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
    {
      eventYards: { 2: 19 },
    },
  ).events;
  assert.ok(snap && dropback && complete && tackle);
  const third = { ...state, down: 3, yardsToDown: 13, yardsToGoal: 77 } as InitialState;
  const during = adjudicate(
    action([snap, dropback, flag('unsportsmanlikeConduct', 'offense'), complete, tackle, accept(-15, 'tackOn')]),
    { startingPlayType: 'pass', elapsedClockSeconds: 7 },
    third,
  );
  assert.deepEqual(series(during), at(3, 9, 73, 593));
  validate(during);
  // The same foul after the down is a dead-ball foul: the first down counts, so it is first and 25 (14-4-9).
  const after = adjudicate(
    action([snap, dropback, complete, tackle, flag('unsportsmanlikeConduct', 'offense'), accept(-15, 'tackOn')]),
    { startingPlayType: 'pass', elapsedClockSeconds: 7 },
    third,
  );
  assert.deepEqual(series(after), at(1, 25, 73, 593));
  validate(after);
});

test('a spot foul is enforced from the foul spot its flag records (14-1-1, spec Q9)', () => {
  // Spec example: from CLE's own 20, holding 15 yards downfield is at its own 35; ten yards back is its own 25.
  const [snap, carry, tackle] = cancel(run());
  assert.ok(snap && carry && tackle);
  const own20 = { ...state, yardsToGoal: 80 } as InitialState;
  const cancelled = adjudicate(
    action([snap, carry, flag('holding', 'offense', undefined, 15), tackle, accept(-10, 'spotFoul')]),
    { elapsedClockSeconds: 6 },
    own20,
  );
  assert.deepEqual(
    cancelled.plays.map(p => [p.playType, p.yardGain]),
    [['penalty', 5]],
  );
  // Team A's foul repeats second down (14-1-2-Item 1): the line to gain stays at the 26-yard line.
  assert.deepEqual(series(cancelled), at(2, 1, 75, 594));
  validate(cancelled, [80, 75]);
  assert.throws(
    () =>
      validate(
        {
          plays: cancelled.plays.map(p => ({ ...p, yardGain: -10 })),
          events: cancelled.events,
        },
        [80, 75],
      ),
    /foul spot/,
  );

  // A foul during an interception return: the turnover stands and the ball goes back from the foul spot.
  const pick = makePlayCase('pass', [
    'snap',
    'dropback',
    'interception',
    'possessionChange',
    'interceptionReturn',
    'tackleInbounds',
  ]).events;
  const plain = adjudicate(pick, { startingPlayType: 'pass', elapsedClockSeconds: 8 });
  const returnEnd = plain.resultingState.yardsToGoal;
  // NE starts the action 40 yards from its goal; the hold is five yards behind the end of the return.
  const flagged = [
    ...pick.slice(0, 5),
    flag('holding', 'offense', away, 40 - (returnEnd + 5)),
    ...pick.slice(5),
    accept(-10, 'spotFoul', away),
  ];
  const standing = adjudicate(action(flagged), { startingPlayType: 'pass', elapsedClockSeconds: 8 });
  assert.deepEqual(
    standing.plays.map(p => [p.playType, p.driveNumber, p.yardGain]),
    [
      ['interception', 5, plain.plays[0]?.yardGain ?? null],
      ['penalty', null, -15],
    ],
  );
  assert.deepEqual(series(standing), at(1, 10, returnEnd + 15, 592, away));
  validate(standing, [60, returnEnd, returnEnd + 15]);

  // A block in the back during the return: the return after the foul is cancelled and the ball goes back 10 yards from
  // the foul spot, five yards in front of the catch (14-1-1).
  const catchSpot = returnEnd + (pick[4]?.eventYards ?? 0);
  const blocked = [
    ...pick.slice(0, 4),
    flag('illegalBlockInTheBack', 'offense', away, 40 - (catchSpot - 5)),
    ...cancel(pick.slice(4)),
    accept(-10, 'spotFoul', away),
  ];
  const cancelledReturn = adjudicate(action(blocked), { startingPlayType: 'pass', elapsedClockSeconds: 8 });
  assert.deepEqual(
    cancelledReturn.events.filter(event => !event.isRecorded).map(event => event.eventName),
    ['interceptionReturn', 'tackleInbounds'],
  );
  assert.deepEqual(series(cancelledReturn), at(1, 10, catchSpot + 5, 592, away));
  validate(cancelledReturn, [60, catchSpot, catchSpot + 5]);
  // Both seams draw the same boundary: the enforcement Play attaches to the action it follows.
  for (const result of [standing, cancelledReturn]) {
    const [actionPlay, enforcementPlay] = result.plays;
    assert.equal(
      hasAttachedEnforcement({
        action: actionPlay,
        actionEvents: result.events.filter(event => event.playId === actionPlay?.playId),
        enforcement: enforcementPlay,
        enforcementEvents: result.events.filter(event => event.playId === enforcementPlay?.playId),
      }),
      true,
    );
  }

  // Only the accepted spot foul's flag may locate the foul.
  assert.throws(
    () =>
      adjudicate(action([...run(), flag('holding', 'defense', undefined, 3), accept(15, 'tackOn')]), {
        elapsedClockSeconds: 6,
      }),
    /spec Q9/,
  );
});

test('a receiving-team foul during a Punt is enforced from the end of the kick or the foul spot (9-5-1-Item 4)', () => {
  // CLE punts 43 yards on fourth and 6 from its own 48: the kick ends at the NE 9 (91 Yards To Goal for NE).
  const fourth = { ...state, down: 4, yardsToDown: 6, yardsToGoal: 52 } as InitialState;
  const [snap, kick, change, ret, tackle] = makePlayCase(
    'punt',
    ['snap', 'punt', 'possessionChange', 'puntReturn', 'tackleInbounds'],
    { eventYards: { 1: 43, 3: 10 } },
  ).events;
  assert.ok(snap && kick && change && ret && tackle);
  const enforce = (foulSpot: number, yards: number, pieces?: Piece[]) =>
    adjudicate(
      action(
        pieces ?? [
          snap,
          kick,
          flag('holding', 'defense', undefined, foulSpot),
          change,
          ...cancel([ret, tackle]),
          accept(yards, 'kickEndOrFoulSpot', away),
        ],
      ),
      { startingPlayType: 'punt', elapsedClockSeconds: 7 },
      fourth,
    );
  for (const [where, foulSpot, yards, expected] of [
    // At the end of the kick: half the distance from the NE 9.
    ['at the end of the kick', 43, -4, 95],
    // Behind the end of the kick, at the NE 6: the foul spot is worse for NE, half the distance from there.
    ['behind the end of the kick', 46, -3, 97],
    // Beyond the end of the kick, at the NE 15: the end of the kick is worse for NE.
    ['beyond the end of the kick', 37, -4, 95],
  ] as const) {
    const result = enforce(foulSpot, yards);
    assert.deepEqual(
      result.plays.map(p => [p.playType, p.driveNumber, p.yardGain]),
      [
        ['punt', 5, null],
        ['penalty', null, 91 - expected],
      ],
      where,
    );
    assert.deepEqual(series(result), at(1, 10, expected, 593, away), where);
    validate(result, [52, 91, expected]);
  }
  // A foul during the return is not a foul during the kick.
  assert.throws(
    () =>
      enforce(0, -4, [
        snap,
        kick,
        change,
        flag('holding', 'offense', away, 0),
        ...cancel([ret, tackle]),
        accept(-4, 'kickEndOrFoulSpot', away),
      ]),
    /during the kick/,
  );
  // A kicking-team foul is not a receiving-team foul.
  assert.throws(
    () =>
      enforce(0, 0, [
        snap,
        kick,
        flag('holding', 'offense', undefined, 20),
        change,
        ret,
        tackle,
        accept(-5, 'kickEndOrFoulSpot', away),
      ]),
    /receiving Team|direction/,
  );
});

// CLE has just scored a touchdown on its fifth Drive, leading 6–0 with 10:00 left in Q2.
const afterTouchdown = {
  ...state,
  homeScore: 6,
  down: null,
  yardsToDown: null,
  clockRunStopStatus: 'stopped',
} as InitialState;
const conversion = (
  type: 'extraPoint' | 'twoPointConversion',
  yardsToGoal: number,
  pieces: readonly Piece[],
  overrides: Partial<Input> = {},
) =>
  adjudicate(action(pieces), { startingPlayType: type, elapsedClockSeconds: 0, driveContext: drive, ...overrides }, {
    ...afterTouchdown,
    yardsToGoal,
  } as InitialState);
const spots = (result: RulebookResult) =>
  Object.fromEntries([...(result.nextPlaySetups ?? [])].map(([type, setup]) => [type, setup.yardsToGoal]));

test('a declined foul leaves an extra point or two-point conversion standing (NFLRB 11-3-3)', () => {
  const kick = makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events;
  const result = conversion('extraPoint', 15, [...kick, flag('offsides', 'defense'), decline]);
  assert.deepEqual(
    result.plays.map(p => p.playType),
    ['extraPoint'],
  );
  assert.equal(result.resultingState.homeScore, 7);
  assert.deepEqual([...result.allowedPlayTypes], ['kickoff', 'onsideKick', 'clock']);
  validate(result);
});

test('an accepted foul that cancels the attempt replays it from either option (NFLRB 11-3-3)', () => {
  // CLE holds during a good kick: back 10 to the 25, or a two-point conversion from the 12.
  const kick = makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events;
  const held = conversion('extraPoint', 15, [
    ...cancel(kick.slice(0, 1)),
    flag('holding', 'offense'),
    ...cancel(kick.slice(1)),
    accept(-10),
  ]);
  assert.deepEqual(
    held.plays.map(p => [p.playType, p.driveNumber, p.playOrder, p.yardGain, p.playDurationSeconds]),
    [['penalty', 5, 4, -10, 0]],
  );
  assert.equal(held.resultingState.homeScore, 6);
  assert.deepEqual(spots(held), { extraPoint: 25, twoPointConversion: 12 });
  validate(held);

  // NE is offside before a two-point snap: half the distance, to the 1; a kick would come from the 8 (half of 15, 14-2-1).
  const early = conversion('twoPointConversion', 2, [flag('offsides', 'defense'), accept(1)]);
  assert.deepEqual(spots(early), { extraPoint: 14, twoPointConversion: 1 });
  validate(early);

  // NE holds on a failed two-point run, which is replayed from the 1.
  const run = makePlayCase('twoPointConversion', [
    'snap',
    'handoff',
    'run',
    'tackleInbounds',
    'twoPointConversionFailed',
  ]).events;
  const replayed = conversion('twoPointConversion', 2, [
    ...cancel(run.slice(0, 1)),
    flag('holding', 'defense'),
    ...cancel(run.slice(1)),
    accept(1),
  ]);
  assert.deepEqual(spots(replayed), { extraPoint: 14, twoPointConversion: 1 });
  validate(replayed); // Clash records the cancelled two-point conversion in a Penalty Play.
  assert.throws(
    () =>
      conversion(
        'extraPoint',
        15,
        [...cancel(kick.slice(0, 1)), flag('holding', 'offense'), ...cancel(kick.slice(1)), accept(-10)],
        { elapsedClockSeconds: 3 },
      ),
    /untimed/,
  );
});

test('a cancelled attempt at 0:00 scores zero and ends the half', () => {
  const kick = makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events;
  const result = conversion(
    'extraPoint',
    15,
    [...cancel(kick.slice(0, 1)), flag('holding', 'offense'), ...cancel(kick.slice(1)), accept(-10)],
    {
      initialState: { ...afterTouchdown, yardsToGoal: 15, clockSecondsRemaining: 0, clockRunStopStatus: 'expired' },
    },
  );
  assert.deepEqual(
    result.plays.map(play => play.playType),
    ['penalty', 'clock'],
  );
  assert.equal(result.events.find(event => event.eventName === 'extraPointGood')?.isRecorded, false);
  assert.equal(result.events.at(-1)?.eventName, 'halftime');
  assert.equal(result.resultingState.homeScore, 6);
  assert.equal(result.resultingState.period, 'Q3');
  assert.deepEqual(spots(result), { kickoff: 35, onsideKick: 65 });
  validate(result);
});

dbTest('cancelled attempts at 0:00 can complete a Game and round-trip through DuckDB', async () => {
  const roundTrips: RoundTripCase[] = [];
  for (const kind of ['extraPoint', 'twoPointConversion'] as const) {
    const fixture = buildUntimedConversionFixture({ conversion: kind, period: 'Q4' });
    const [beforeTouchdown, beforeAttempt] = fixture.states.map(state => parseGameState({ ...state, awayScore: 7 }));
    const cancelled = cancel(fixture.events.filter(event => event.playId === 2));
    const penalty =
      kind === 'extraPoint'
        ? [flag('holding', 'offense'), accept(-10)]
        : [flag('holding', 'offense'), flag('holding', 'defense'), offsetting];
    const result = rulebook.adjudicatePlay({
      initialState: beforeAttempt,
      startingPlayType: kind,
      events: action([...cancelled, ...penalty]),
      elapsedClockSeconds: 0,
      lastUsedPlayId: 1,
      driveContext: { lastDriveNumber: 1, active: { possessionTeamId: home, lastPlayOrder: 1 } },
    });
    assert.deepEqual([result.resultingState.homeScore, result.resultingState.awayScore], [6, 7]);
    assert.equal(result.regulationEnd, 'complete');
    const [penaltyPlay, clock] = result.plays;
    assert.equal(penaltyPlay.playType, 'penalty');
    assert.equal(clock.playType, 'clock');
    roundTrips.push({
      ...fixture,
      outcomes: undefined,
      finalSituation: result.resultingState,
      plays: [fixture.plays[0], ...result.plays],
      events: [...fixture.events.filter(event => event.playId === 1), ...result.events],
      states: [
        beforeTouchdown,
        beforeAttempt,
        parseGameState({ ...result.clockInitialState, playId: clock.playId, gameStateSequence: clock.playId }),
        parseGameState({ ...result.resultingState, playId: 999, gameStateSequence: 999 }),
      ],
    });
  }
  for (const fixture of roundTrips)
    assert.partialDeepStrictEqual(calculateGameStats(fixture).teams[0], {
      rushTwoPointConversions: 0,
      passTwoPointConversions: 0,
      twoPointMade: 0,
    });
  await checkStatsRoundTrips(roundTrips);
});

test('a foul during a good extra point is enforced on the Kickoff (NFLRB 11-3-3-Item 4)', () => {
  // NE roughs the holder on CLE's good kick: CLE kicks off from the NE 50 instead of its 35.
  const kick = makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events;
  const result = conversion('extraPoint', 15, [
    kick[0] as Event,
    flag('unnecessaryRoughness', 'defense'),
    ...kick.slice(1),
    accept(-15, 'tackOn', away),
  ]);
  assert.deepEqual(
    result.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber, p.yardGain]),
    [
      ['extraPoint', home, 5, null],
      ['penalty', away, null, -15],
    ],
  );
  assert.equal(result.resultingState.homeScore, 7);
  assert.equal(result.enforcementInitialState?.yardsToGoal, 35);
  assert.deepEqual(spots(result), { kickoff: 50, onsideKick: 50 });
  validate(result);
});

test('a foul during a score is enforced on the next Play when the score stands (NFLRB 14-2-3)', () => {
  // CLE runs 20 yards for a touchdown; NE's late hit moves the extra point to the 8 and the conversion to the 1.
  const touchdown = adjudicate(
    action([
      ...run(['snap', 'run', 'touchdown'], { eventYards: { 1: 20 } }),
      flag('unnecessaryRoughness', 'defense'),
      accept(7, 'tackOn'),
    ]),
    { elapsedClockSeconds: 5 },
    { ...state, yardsToGoal: 20 } as InitialState,
  );
  assert.deepEqual(
    touchdown.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber, p.playOrder, p.yardGain]),
    [
      ['rush', home, 5, 4, 20],
      ['penalty', home, 5, 5, 7],
    ],
  );
  assert.equal(touchdown.resultingState.homeScore, 6);
  assert.deepEqual(spots(touchdown), { extraPoint: 8, twoPointConversion: 1 });
  validate(touchdown);

  // NE roughs the kicker on CLE's good Field Goal from the NE 13: CLE kicks off from the NE 50.
  const fieldGoal = adjudicate(
    action([
      ...makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).events.slice(0, 1),
      flag('unnecessaryRoughness', 'defense'),
      ...makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).events.slice(1),
      accept(-15, 'tackOn', away),
    ]),
    { startingPlayType: 'fieldGoal', elapsedClockSeconds: 5 },
    { ...state, down: 4, yardsToDown: 3, yardsToGoal: 13 } as InitialState,
  );
  assert.deepEqual(
    fieldGoal.plays.map(p => [p.playType, p.possessionTeamId, p.driveNumber]),
    [
      ['fieldGoal', home, 5],
      ['penalty', away, null],
    ],
  );
  assert.equal(fieldGoal.resultingState.homeScore, 3);
  assert.deepEqual(spots(fieldGoal), { kickoff: 50, onsideKick: 50 });
  validate(fieldGoal);
  assert.throws(
    () =>
      adjudicate(
        action([
          ...run(['snap', 'run', 'touchdown'], { eventYards: { 1: 20 } }),
          flag('unnecessaryRoughness', 'defense'),
          accept(7, 'tackOn', away),
        ]),
        { elapsedClockSeconds: 5 },
        { ...state, yardsToGoal: 20 } as InitialState,
      ),
    /belongs to the Team that next has the ball|direction/,
  );
});

test('defensive and offsetting fouls close the half when the down expires the Clock', () => {
  const [snap, carry, tackle] = cancel(run());
  for (const events of [
    action([snap, carry, flag('holding', 'defense'), tackle, accept(5)]),
    action([snap, flag('holding', 'offense'), carry, flag('holding', 'defense'), tackle, offsetting]),
  ]) {
    const result = adjudicate(events, { elapsedClockSeconds: 6 }, { ...state, clockSecondsRemaining: 6 });
    assert.deepEqual(
      result.plays.map(play => play.playType),
      ['penalty', 'clock'],
    );
    assert.deepEqual(
      result.events.slice(-2).map(event => event.eventName),
      ['endOfHalf', 'halftime'],
    );
    assert.equal(result.resultingState.period, 'Q3');
    assert.equal(result.nextPlaySetups?.get('kickoff')?.yardsToGoal, 35);
    validate(result);
  }
});

test('a standing rush at 0:00 carries its result across the quarter without tack-on yards', () => {
  const events = run();
  const initial = { ...state, period: 'Q3' as const, clockSecondsRemaining: 6 };
  const clean = adjudicate(events, { elapsedClockSeconds: 6 }, initial);
  const result = adjudicate(
    action([...events, flag('unnecessaryRoughness', 'defense'), accept(15, 'tackOn')]),
    { elapsedClockSeconds: 6 },
    initial,
  );
  assert.deepEqual(
    result.plays.map(play => play.playType),
    ['rush', 'clock'],
  );
  assert.deepEqual(result.resultingState, clean.resultingState);
  assert.equal(result.resultingState.period, 'Q4');
  validate(result);
});

test('a field goal at 0:00 keeps the points and the standard kickoff spot in the next quarter', () => {
  const events = makePlayCase('fieldGoal', ['snap', 'fieldGoalKick', 'fieldGoalGood']).events;
  const result = adjudicate(
    action([...events, flag('unnecessaryRoughness', 'defense'), accept(-15, 'tackOn', away)]),
    { startingPlayType: 'fieldGoal', elapsedClockSeconds: 5 },
    { ...state, period: 'Q3', clockSecondsRemaining: 5, yardsToGoal: 20 },
  );
  assert.deepEqual(
    result.plays.map(play => play.playType),
    ['fieldGoal', 'clock'],
  );
  assert.equal(result.resultingState.homeScore, 3);
  assert.equal(result.resultingState.period, 'Q4');
  assert.equal(result.nextPlaySetups?.get('kickoff')?.yardsToGoal, 35);
  validate(result);
});

test('a touchdown at 0:00 keeps its required attempt at the standard spots', () => {
  const events = run(['snap', 'run', 'touchdown'], { eventYards: { 1: 20 } });
  const result = adjudicate(
    action([...events, flag('unnecessaryRoughness', 'defense'), accept(7, 'tackOn')]),
    { elapsedClockSeconds: 5 },
    { ...state, clockSecondsRemaining: 5, yardsToGoal: 20 },
  );
  assert.deepEqual(
    result.plays.map(play => play.playType),
    ['rush'],
  );
  assert.equal(result.resultingState.homeScore, 6);
  assert.equal(result.resultingState.clockSecondsRemaining, 0);
  assert.deepEqual(spots(result), { extraPoint: 15, twoPointConversion: 2 });
  validate(result);
});

test('a replayed free kick is enforced from the previous spot, never the spot of the foul (NFLRB 14-5-2)', () => {
  const kick = makePlayCase('kickoff', ['kickoff', 'kickoffReturn', 'tackleInbounds']).events;
  assert.throws(
    () =>
      adjudicate(
        action([
          ...cancel(kick.slice(0, 1)),
          flag('holding', 'defense', undefined, 0),
          ...cancel(kick.slice(1)),
          accept(10, 'spotFoul'),
        ]),
        { startingPlayType: 'kickoff', elapsedClockSeconds: 0 },
        {
          ...state,
          possessionTeamId: away,
          down: null,
          yardsToDown: null,
          yardsToGoal: 35,
          clockRunStopStatus: 'stopped',
        } as InitialState,
      ),
    /previous spot/,
  );
});

test('the Rulebook reports a First Down only when the action earns it and the new series stands', () => {
  const earned = (result: RulebookResult) => result.firstDown === true;
  const short = run(['snap', 'run', 'tackleInbounds'], { eventYards: { 1: 3 } });
  // Second and 6 at the 60: an 8-yard run reaches the line to gain; a 3-yard run does not.
  assert.equal(earned(adjudicate(run(), { elapsedClockSeconds: 6 })), true);
  assert.equal(earned(adjudicate(short, { elapsedClockSeconds: 5 })), false);
  // A scramble: a called Pass becomes the quarterback's Rush.
  const scramble = makePlayCase('rush', ['snap', 'dropback', 'run', 'tackleInbounds'], { eventYards: { 2: 7 } });
  assert.equal(earned(adjudicate(scramble.events, { startingPlayType: 'pass', elapsedClockSeconds: 6 })), true);
  // A teammate's recovery advance carries the action past the line to gain.
  const recovered = makePlayCase('rush', ['snap', 'run', 'fumble', 'fumbleRecovered(A)', 'tackleInbounds'], {
    eventYards: { 1: 3, 3: 6 },
    namedRecoveryTackles: true,
  });
  assert.equal(earned(adjudicate(recovered.events, { elapsedClockSeconds: 6 })), true);
  // A scrimmage touchdown.
  const goalToGo: InitialState = { ...state, down: 3, yardsToDown: 8, yardsToGoal: 8 };
  const touchdown = run(['snap', 'run', 'touchdown'], { eventYards: { 1: 8 } });
  assert.equal(earned(adjudicate(touchdown, { elapsedClockSeconds: 5 }, goalToGo)), true);
  // Defensive fouls that give a first down the action did not earn: a Penalty First Down.
  const [snap, carry, tackle] = cancel(run());
  assert.ok(snap && carry && tackle);
  const holding = adjudicate(action([snap, carry, flag('holding', 'defense'), tackle, accept(5)]), {
    elapsedClockSeconds: 6,
  });
  assert.deepEqual([series(holding).down, earned(holding)], [1, false]);
  const roughness = adjudicate(action([...short, flag('unnecessaryRoughness', 'defense'), accept(15, 'tackOn')]), {
    elapsedClockSeconds: 5,
  });
  assert.deepEqual([series(roughness).down, earned(roughness)], [1, false]);
  // A defensive foul after an action that reached the line to gain leaves its first down standing.
  const after = adjudicate(action([...run(), flag('unnecessaryRoughness', 'defense'), accept(15, 'tackOn')]), {
    elapsedClockSeconds: 6,
  });
  assert.equal(earned(after), true);
  // An offensive foul that cancels the gain replays the Down.
  const cancelled = adjudicate(action([snap, carry, flag('holding', 'offense'), tackle, accept(-10)]), {
    elapsedClockSeconds: 6,
  });
  assert.equal(earned(cancelled), false);
  // A Team A foul during a down that stands takes the new series away unless the ball still reaches the line to gain;
  // the same foul after the down is a dead-ball foul and the first down counts (14-1-2-Item 1, 14-4-9).
  const [pSnap, dropback, complete, pTackle] = makePlayCase(
    'pass',
    ['snap', 'dropback', 'passComplete', 'tackleInbounds'],
    { eventYards: { 2: 19 } },
  ).events;
  assert.ok(pSnap && dropback && complete && pTackle);
  const third = { ...state, down: 3, yardsToDown: 13, yardsToGoal: 77 } as InitialState;
  const pass = (events: Piece[]) =>
    adjudicate(action(events), { startingPlayType: 'pass', elapsedClockSeconds: 7 }, third);
  const foul = [flag('unsportsmanlikeConduct', 'offense'), accept(-15, 'tackOn')] as const;
  assert.equal(earned(pass([pSnap, dropback, foul[0], complete, pTackle, foul[1]])), false);
  assert.equal(earned(pass([pSnap, dropback, complete, pTackle, ...foul])), true);
  // Reaching the line to gain as the Period runs out still earns the first down.
  const expiring = adjudicate(run(), { elapsedClockSeconds: 6 }, { ...state, period: 'Q3', clockSecondsRemaining: 6 });
  assert.deepEqual([expiring.resultingState.period, earned(expiring)], ['Q4', true]);
});
