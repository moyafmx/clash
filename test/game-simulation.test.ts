import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KNEEL_SECONDS } from '../src/action-generator.ts';
import { isOut, type LeagueId, SNAP_START_EVENTS } from '../src/football-entities.ts';
import { checkGameRecords } from '../src/game-records.ts';
import { runBetweenPlays, runsBetweenPlays } from '../src/game-simulation/runoff.ts';
import {
  type GameRecorder,
  loadSeasonData,
  prepareGame,
  simulateGame,
  simulateSeason,
} from '../src/game-simulation.ts';
import { calculateGameStats } from '../src/game-stats.ts';
import { createRandom } from '../src/random.ts';
import type { GameStateValues } from '../src/rulebook/types.ts';
import { createRulebook } from '../src/rulebook.ts';

const data = loadSeasonData();
const settings = { leagueId: 'SIM1' as LeagueId };
const simulate = (scheduledGameId: string, seed: number) => {
  const scheduledGame = data.scheduledGames.find(game => game.scheduledGameId === scheduledGameId);
  assert.ok(scheduledGame);
  return simulateGame({ scheduledGame, players: data.players, seed, settings });
};

type ClockBetweenPlays = 'stopWhenOutbounds' | 'nfl';
const batches = new Map<string, ReturnType<typeof simulateGame>[]>();
/**
 * The first `count` Scheduled Games simulated with `seed` and `clockBetweenPlays`. Each Game is simulated once per
 * test file and shared by every test that reads it, so tests must not change the records.
 */
function games(count: number, seed = 1, clockBetweenPlays: ClockBetweenPlays = 'stopWhenOutbounds') {
  const key = `${seed}:${clockBetweenPlays}`;
  const batch = batches.get(key) ?? [];
  batches.set(key, batch);
  for (const scheduledGame of data.scheduledGames.slice(batch.length, count))
    batch.push(
      simulateGame({ scheduledGame, players: data.players, seed, settings: { ...settings, clockBetweenPlays } }),
    );
  return batch.slice(0, count);
}

test('a seeded Game runs from the opening Kickoff to End of Game and passes complete-Game validation', () => {
  const [first] = games(1, 3);
  assert.ok(first);
  const { records, stats } = first;
  assert.equal(records.game.gameId, 'gm0001');
  assert.equal(records.plays[0]?.playType, 'kickoff');
  assert.equal(records.events?.at(-1)?.eventName, 'endOfGame');
  assert.equal(records.states.at(-1)?.playId, 999);
  checkGameRecords(records);
  const final = records.states.at(-1);
  const points = new Map(stats.teams.map(team => [team.teamId, team.points]));
  assert.deepEqual(
    [points.get(records.game.homeTeamId), points.get(records.game.awayTeamId)],
    [final?.homeScore, final?.awayScore],
  );
  assert.ok(
    records.states.every(state => state.period !== 'OT'),
    'seed 3 ends in regulation',
  );
  assert.equal(
    stats.teams.reduce((sum, team) => sum + team.timeOfPossession, 0),
    3600,
    'possession accounts for all four Periods',
  );
});

test('the same seed reproduces the Game and another seed changes it', () => {
  assert.deepEqual(simulate('gm0001', 7).records, simulate('gm0001', 7).records);
  assert.notDeepEqual(simulate('gm0001', 7).records.plays, simulate('gm0001', 8).records.plays);
  assert.notDeepEqual(simulate('gm0001', 7).records.plays, simulate('gm0002', 7).records.plays);
});

test('a Game tied after regulation plays overtime to its end', () => {
  // Seed 95 is the first seed that ties gm0003. If a simulation change ends it in regulation, find the new first seed
  // with `npm run sim:ot-seed`: see ../scripts/find-overtime-seed.ts.
  const tied = simulate('gm0003', 95).records;
  assert.ok(
    tied.states.some(state => state.period === 'OT'),
    'gm0003 with seed 95 no longer reaches overtime: run `npm run sim:ot-seed` and use its first seed',
  );
  assert.equal(tied.events?.at(-1)?.eventName, 'endOfGame');
  checkGameRecords(tied);
});

/** A Game Recorder stand-in whose last Play ended with `ending`, recording the runoff it is charged. */
function afterEnding(ending: string, state: Partial<GameStateValues>) {
  const charged: number[] = [];
  const recorder = {
    next: { ...createRulebook({ game: kneelGame, toss: () => 'home' }).openingSetup.initialState, ...state },
    events: [{ eventName: ending }],
    runClock: (seconds: number) => charged.push(seconds),
    warn: () => charged.push(-1),
    expirePeriod: () => charged.push(-2),
  } as unknown as GameRecorder;
  return { recorder, charged };
}

const kneelGame = prepareGame(data.scheduledGames[0] ?? assert.fail('no Scheduled Game'), {
  leagueId: 'SIM1' as LeagueId,
  players: data.players,
}).game;
const lateInHalf = {
  period: 'Q2',
  clockSecondsRemaining: 110,
  clockRunStopStatus: 'running',
  down: 2,
  yardsToGoal: 40,
} as const;

test('a kneel keeps the Clock running and charges the same play-clock runoff in both modes, never a hurry-up', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const runoffs = (['stopWhenOutbounds', 'nfl'] as const).map(clock => {
      const { recorder, charged } = afterEnding('kneel', lateInHalf);
      assert.equal(runsBetweenPlays(recorder, clock), true);
      runBetweenPlays(recorder, createRandom(seed), clock);
      return charged;
    });
    assert.deepEqual(runoffs[0], runoffs[1]);
    const [seconds] = runoffs[0] ?? [];
    assert.ok(seconds !== undefined && seconds >= KNEEL_SECONDS.untilSnap[0] && seconds <= KNEEL_SECONDS.untilSnap[1]);
  }
  // The same spot after a run draws the hurry-up.
  const { recorder, charged } = afterEnding('tackleInbounds', lateInHalf);
  runBetweenPlays(recorder, createRandom(1), 'nfl');
  assert.ok((charged[0] ?? 0) <= 13, `hurry-up runoff ${charged[0]}`);
});

test('a leader that starts kneeling in Q4 keeps the ball to the end of the Game in both modes', () => {
  let kneelOuts = 0;
  // Seed 2 exercises a random offensive timeout roll immediately after a kneel.
  for (const clockBetweenPlays of ['stopWhenOutbounds', 'nfl'] as const)
    for (const { records } of games(24, 2, clockBetweenPlays)) {
      const first = records.events.find(event => event.eventName === 'kneel');
      if (!first) continue;
      const kneelPlay = records.plays.find(play => play.playId === first.playId);
      const period = records.states.find(state => state.playId === first.playId)?.period;
      if (period !== 'Q4' || !kneelPlay) continue;
      kneelOuts++;
      const later = records.plays.filter(play => play.playId > first.playId && play.playType !== 'clock');
      assert.ok(
        later.every(play => play.possessionTeamId === kneelPlay.possessionTeamId),
        `${records.game.gameId} (${clockBetweenPlays}) gave the ball back after kneeling`,
      );
      assert.equal(records.events.at(-1)?.eventName, 'endOfGame');
    }
  assert.ok(kneelOuts >= 20, `kneel-outs ${kneelOuts}`);
});

test('whole Games choose only Play Types the Rulebook allows', () => {
  // simulateGame throws if the Play Sheet picks a Play Type outside the allowed set.
  for (const seed of [1, 2, 3]) assert.equal(games(8, seed).length, 8);
});

test('in whole Games, no Clock Play charges a timeout for the Two-Minute Warning, and Teams spend timeouts late in Q4', () => {
  let lateTimeouts = 0;
  for (const { records } of games(16)) {
    const byPlay = new Map<number, string[]>();
    for (const event of records.events)
      byPlay.set(event.playId, [...(byPlay.get(event.playId) ?? []), event.eventName]);
    for (const names of byPlay.values()) assert.ok(!(names.includes('timeout') && names.includes('twoMinuteWarning')));
    for (const event of records.events) {
      if (event.eventName !== 'timeout') continue;
      const before = records.states.find(s => s.playId === event.playId);
      if (before?.period === 'Q4' && before.clockSecondsRemaining <= 150) lateTimeouts++;
    }
  }
  assert.ok(lateTimeouts > 16, `late Q4 timeouts ${lateTimeouts}`);
});

test('the NFL Clock between Plays runs on after out-of-bounds endings, so Games have fewer snaps than when it stops', () => {
  const snaps = (clockBetweenPlays: ClockBetweenPlays) =>
    games(8, 1, clockBetweenPlays).reduce(
      (sum, { stats }) =>
        sum + stats.teams.reduce((s, team) => s + team.passAttempts + team.rushAttempts + team.sacked, 0),
      0,
    );
  const [stopping, nfl] = [snaps('stopWhenOutbounds'), snaps('nfl')];
  assert.ok(nfl < stopping * 0.95, `NFL ${nfl} against stopWhenOutbounds ${stopping} snaps`);
});

test('simulateGame returns each injury, recorded as the last Event of its Play, and the Player leaves the Game unless he must play quarterback or kick', () => {
  const batch = games(4);
  assert.ok(
    batch.some(game => game.records.injuries.length > 0),
    'four seeded Games record at least one injury',
  );
  for (const { records } of batch) {
    const { injuries } = records;
    const recorded = records.events.filter(event => event.eventName === 'injury');
    assert.deepEqual(
      recorded.map(event => [event.playId, event.mainPlayerId ?? event.relatedPlayerId, event.eventDetails]),
      injuries.map(injury => [injury.playId, injury.playerId, injury.injuryType]),
    );
    for (const injury of injuries) {
      const { game } = records;
      assert.deepEqual(
        [injury.leagueId, injury.seasonId, injury.gameId, injury.injuryWeekStart],
        [game.leagueId, game.seasonId, game.gameId, game.week],
      );
      assert.ok(Number.isInteger(injury.totalInjuryWeeks) && injury.totalInjuryWeeks >= 0);
      assert.equal(injury.injuryWeekEnd, injury.injuryWeekStart + injury.totalInjuryWeeks);
      assert.equal(injury.teamId, data.players.find(player => player.playerId === injury.playerId)?.teamId);
      // With no healthy Player left to play quarterback or kick, the injured one stays in for that role.
      const position = data.players.find(player => player.playerId === injury.playerId)?.detailedPosition ?? '';
      if (['QB', 'K', 'P'].includes(position)) continue;
      const later = records.events.filter(
        event =>
          event.playId > injury.playId &&
          (event.mainPlayerId === injury.playerId || event.relatedPlayerId === injury.playerId),
      );
      assert.deepEqual(later, [], `${injury.playerId} plays after his injury`);
    }
  }
});

test('a Season carries injuries: a Player out in a Week plays only to play quarterback or kick', () => {
  const season = simulateSeason({
    data: { ...data, scheduledGames: data.scheduledGames.filter(game => game.week <= 4) },
    seed: 1,
    settings,
  });
  const injuries = season.flatMap(game => game.records.injuries);
  const position = new Map(data.players.map(player => [player.playerId, player.detailedPosition]));
  let missed = 0;
  for (const { records } of season) {
    const { week, homeTeamId, awayTeamId } = records.game;
    const out = injuries.filter(
      injury => isOut(injury, week) && (injury.teamId === homeTeamId || injury.teamId === awayTeamId),
    );
    const playing = new Set(records.events.flatMap(event => [event.mainPlayerId, event.relatedPlayerId]));
    for (const injury of out) {
      if (!playing.has(injury.playerId)) missed++;
      else
        assert.ok(
          ['QB', 'K', 'P'].includes(position.get(injury.playerId) ?? ''),
          `${injury.playerId} plays in Week ${week} while out`,
        );
    }
  }
  assert.ok(missed > 10, `injured Players miss later Games (${missed})`);
  assert.ok(
    injuries.some(injury => injury.totalInjuryWeeks === 0),
    'some injuries are 0 Weeks: the Player can play next Week',
  );
  const again = simulateSeason({
    data: { ...data, scheduledGames: data.scheduledGames.filter(game => game.week <= 2) },
    seed: 1,
    settings,
  });
  assert.deepEqual(
    again.flatMap(game => game.records.injuries),
    injuries.filter(injury => injury.injuryWeekStart <= 2),
    'the same seed reproduces the Season',
  );
});

test('each Snap Count is the actions played out with the Player on Field; Games played follow the NFL rule', () => {
  for (const { records, stats } of games(3)) {
    const actions = records.plays.filter(play =>
      SNAP_START_EVENTS.has(
        records.events.find(event => event.playId === play.playId && event.eventOrder === 1)?.eventName ?? '',
      ),
    ).length;
    assert.ok(
      records.plays.some(
        play => records.events.find(e => e.playId === play.playId && e.eventOrder === 1)?.eventName === 'flag',
      ),
      'a foul before the snap starts a Play with no snap',
    );
    for (const teamId of [records.game.homeTeamId, records.game.awayTeamId]) {
      const counts = records.sidelineStats.filter(count => count.teamId === teamId);
      assert.equal(
        counts.reduce((sum, count) => sum + count.snaps, 0),
        11 * actions,
      );
      assert.ok(counts.every(count => count.snaps >= 1 && count.snaps <= actions));
    }
    const snapsOf = new Map(records.sidelineStats.map(count => [count.playerId, count.snaps]));
    for (const player of stats.players) {
      assert.equal(player.snaps, snapsOf.get(player.playerId) ?? 0, player.playerId);
      assert.equal(player.gamesPlayed, player.snaps > 0 ? 1 : 0);
    }
    assert.ok(
      stats.players.some(player => player.gamesPlayed === 0),
      'some rostered Players never take the field',
    );
  }
});

test('the Game check rejects Sideline Stats that do not fit the Game', () => {
  const [first] = games(1);
  assert.ok(first);
  const { records } = first;
  const [a, b] = records.sidelineStats.filter(count => count.teamId === records.game.homeTeamId);
  assert.ok(a && b);
  const opponent = records.game.awayTeamId;
  const change = (
    edit: (count: (typeof records.sidelineStats)[number]) => (typeof records.sidelineStats)[number] | undefined,
  ) => checkGameRecords({ ...records, sidelineStats: records.sidelineStats.flatMap(count => edit(count) ?? []) });
  assert.throws(
    () => change(count => (count === a ? { ...count, snaps: count.snaps + 1 } : count)),
    /not 11 per action/,
  );
  assert.throws(() => change(count => (count === a ? undefined : count)), /not 11 per action/);
  assert.throws(() => change(count => (count === a ? { ...count, teamId: opponent } : count)), /not on his Team/);
  assert.throws(
    () => change(count => (count === a ? { ...count, receivingFirstDowns: count.receivingFirstDowns + 1 } : count)),
    /differ from its Passing/,
  );
  assert.throws(
    () => change(count => (count === b ? { ...count, playerId: a.playerId } : count)),
    /two rows of Sideline Stats/,
  );
  assert.throws(
    () =>
      change(count =>
        count === a
          ? { ...count, snaps: 10_000 }
          : count === b
            ? { ...count, snaps: count.snaps + a.snaps - 10_000 }
            : count,
      ),
    /more than the/,
  );
});

test("each Team's Player First Downs and Fourth Down Conversions add up to its reconstructed totals", () => {
  const credited = { rush: 0, pass: 0, fourth: 0 };
  for (const { records, stats } of games(8)) {
    for (const team of stats.teams) {
      const players = stats.players.filter(player => player.teamId === team.teamId);
      const sum = (key: keyof (typeof players)[number]) =>
        players.reduce((total, player) => total + Number(player[key]), 0);
      assert.equal(sum('rushFirstDowns'), team.firstDownsRush, `${records.game.gameId} ${team.teamId} rushing`);
      assert.equal(sum('passFirstDowns'), team.firstDownsPass, `${records.game.gameId} ${team.teamId} passing`);
      assert.equal(sum('receivingFirstDowns'), team.firstDownsPass, `${records.game.gameId} ${team.teamId} receiving`);
      assert.equal(
        sum('rushFourthDownConversions') + sum('passFourthDownConversions'),
        team.fourthDownConversions,
        `${records.game.gameId} ${team.teamId} fourth down`,
      );
      assert.equal(sum('receivingFourthDownConversions'), sum('passFourthDownConversions'));
      credited.rush += sum('rushFirstDowns');
      credited.pass += sum('passFirstDowns');
      credited.fourth += sum('rushFourthDownConversions') + sum('passFourthDownConversions');
    }
    const sideline = new Map(records.sidelineStats.map(row => [row.playerId, row]));
    for (const player of stats.players)
      assert.equal(player.rushFirstDowns, sideline.get(player.playerId)?.rushFirstDowns ?? 0, player.playerId);
  }
  assert.ok(credited.rush > 0 && credited.pass > 0 && credited.fourth > 0, 'seeded Games earn each kind');
});

test('seeded Games credit a scramble to the quarterback and no first down to a later carrier', () => {
  let scrambles = 0;
  let recoverers = 0;
  for (const { records } of games(8)) {
    const sideline = new Map(records.sidelineStats.map(row => [row.playerId, row]));
    const states = [...records.states].sort((a, b) => a.playId - b.playId);
    // Each Play's own rusher or receiver: the only Players its first down can credit.
    const chances = new Map<string, number>();
    for (const play of records.plays) {
      const events = records.events.filter(event => event.playId === play.playId && event.isRecorded);
      const first = events.find(event => ['run', 'kneel', 'sack', 'passComplete'].includes(event.eventName));
      const carrier = first?.eventName === 'passComplete' ? first.relatedPlayerId : first?.mainPlayerId;
      if (carrier) chances.set(carrier, (chances.get(carrier) ?? 0) + 1);
    }
    for (const play of records.plays) {
      const events = records.events.filter(event => event.playId === play.playId && event.isRecorded);
      const names: string[] = events.map(event => event.eventName);
      const initial = states.find(state => state.playId === play.playId);
      const next = states.find(state => state.playId > play.playId);
      const dropback = events.find(event => event.eventName === 'dropback');
      const run = events.find(event => event.eventName === 'run');
      // A clean scramble that earns a new series: the quarterback drops back and runs, with no foul or turnover.
      if (
        dropback &&
        run?.mainPlayerId === dropback.mainPlayerId &&
        run.mainPlayerId !== null &&
        !names.some(name => ['flag', 'fumble', 'possessionChange'].includes(name)) &&
        initial?.down !== null &&
        initial?.yardsToDown !== null &&
        (run.eventYards ?? 0) >= (initial?.yardsToDown ?? Infinity)
      ) {
        assert.ok(next && (next.down === 1 || names.includes('touchdown')), `Play ${play.playId} reaches the line`);
        assert.ok((sideline.get(run.mainPlayerId)?.rushFirstDowns ?? 0) > 0, `${run.mainPlayerId} scrambled`);
        scrambles++;
      }
      // A teammate who recovers a fumble and advances carries after the action: his first downs never outnumber the
      // Plays he ran or caught himself.
      for (const recovery of events.filter(event => event.eventName === 'fumbleRecovered')) {
        const recoverer = recovery.relatedPlayerId;
        const fumble = events.find(event => event.eventName === 'fumble');
        if (recoverer === null || recovery.relatedPlayerTeamId !== play.possessionTeamId) continue;
        if (fumble?.mainPlayerId === recoverer) continue;
        const row = sideline.get(recoverer);
        const credited = (row?.rushFirstDowns ?? 0) + (row?.receivingFirstDowns ?? 0);
        assert.ok(credited <= (chances.get(recoverer) ?? 0), `${recoverer} recovered on Play ${play.playId}`);
        recoverers++;
      }
    }
  }
  assert.ok(scrambles > 0, 'seeded Games hold a scramble first down');
  assert.ok(recoverers > 0, 'seeded Games hold an own-Team fumble recovery');
});

test('Game Stats reject Sideline Stats whose Player First Downs differ from the Plays', () => {
  const [first] = games(1);
  assert.ok(first);
  const { records } = first;
  type Row = (typeof records.sidelineStats)[number];
  const change = (edit: (row: Row) => Row) =>
    calculateGameStats({ ...records, sidelineStats: records.sidelineStats.map(edit) });
  const rusher = records.sidelineStats.find(row => row.rushFirstDowns > 0);
  const teammate = records.sidelineStats.find(
    row => row.teamId === rusher?.teamId && row.playerId !== rusher.playerId && row.rushFirstDowns === 0,
  );
  const receiver = records.sidelineStats.find(row => row.receivingFirstDowns > 0);
  const otherReceiver = records.sidelineStats.find(
    row => row.teamId === receiver?.teamId && row.playerId !== receiver.playerId && row.receivingFirstDowns === 0,
  );
  const converter = records.sidelineStats.find(row => row.rushFirstDowns > row.rushFourthDownConversions);
  assert.ok(rusher && teammate && receiver && otherReceiver && converter);
  assert.throws(
    () =>
      change(row =>
        row === rusher
          ? { ...row, rushFirstDowns: row.rushFirstDowns - 1 }
          : row === teammate
            ? { ...row, rushFirstDowns: 1 }
            : row,
      ),
    /Sideline Stats have .* rushFirstDowns/,
    'a first down moved to a teammate',
  );
  assert.throws(
    () =>
      change(row =>
        row === receiver
          ? { ...row, receivingFirstDowns: row.receivingFirstDowns - 1 }
          : row === otherReceiver
            ? { ...row, receivingFirstDowns: 1 }
            : row,
      ),
    /receivingFirstDowns/,
    'a catch credited to the wrong receiver',
  );
  assert.throws(
    () =>
      change(row =>
        row === converter ? { ...row, rushFourthDownConversions: row.rushFourthDownConversions + 1 } : row,
      ),
    /rushFourthDownConversions/,
    'a first down not earned on fourth down',
  );
});

test('multiple long touchdowns and pick sixes accumulate for the same passer', () => {
  const longGame = simulate('gm0007', 1);
  const turnoverGame = simulate('gm0007', 129);
  assert.equal(longGame.stats.players.find(p => p.playerId === 'pl1193')?.passTouchdowns40Plus, 2);
  assert.equal(turnoverGame.stats.players.find(p => p.playerId === 'pl1193')?.pickSixesThrown, 2);
});

test('a declined kickoff flag can follow a lost return fumble on the continuation Play', () => {
  const { records, stats } = simulate('gm0007', 15);
  const events = records.events ?? [];
  const index = events.findIndex(
    (event, i) =>
      event.eventName === 'kickoffReturn' &&
      events[i - 1]?.eventName === 'flag' &&
      events[i + 1]?.eventName === 'fumble' &&
      events[i + 2]?.eventName === 'fumbleLost',
  );
  const returned = events[index];
  assert.ok(returned);
  const declined = events.find(e => e.playId === returned.playId + 1 && e.eventName === 'penaltyDeclined');
  assert.ok(declined);
  const player = stats.players.find(p => p.playerId === returned.mainPlayerId);
  assert.ok(player && player.kickReturns >= 1 && player.fumblesLost >= 1);
  assert.throws(() => checkGameRecords({ ...records, events: events.filter(e => e !== declined) }), /penalty outcome/);
});
