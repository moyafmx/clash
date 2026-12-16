import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Player, PlayerId, TeamId } from '../src/football-entities.ts';
import { loadSeasonData } from '../src/game-simulation.ts';
import { formations } from '../src/personnel/formations.ts';
import { type FieldPersonnel, type FormationKind, preparePersonnel } from '../src/personnel.ts';
import { createRandom } from '../src/random.ts';

const data = loadSeasonData();
const teams = [...new Set(data.players.map(player => player.teamId))].sort();
const rosters = (home: TeamId, away: TeamId) =>
  new Map<TeamId, readonly Player[]>([home, away].map(team => [team, data.players.filter(p => p.teamId === team)]));
const prepare = (home: string, away: string, receiverRestShare = 0.25) =>
  preparePersonnel({
    homeTeamId: home as TeamId,
    rosters: rosters(home as TeamId, away as TeamId),
    receiverRestShare,
  });

test('every Formation fills for all 32 Teams with distinct healthy Players and a center on the line', () => {
  assert.equal(teams.length, 32);
  const random = createRandom(1);
  for (const [index, team] of teams.entries()) {
    const opponent = teams[(index + 1) % teams.length] as TeamId;
    const { personnel } = prepare(team, opponent);
    for (const kind of Object.keys(formations) as FormationKind[])
      for (let draw = 0; draw < 20; draw++)
        for (const [offense, defense] of [
          [team, opponent],
          [opponent, team],
        ] as const) {
          const onField = personnel.fill(kind, offense, defense, random);
          for (const [side, lineup, counts] of [
            [offense, onField.offense, onField.formation.offense],
            [defense, onField.defense, onField.formation.defense],
          ] as const) {
            const players = [...lineup.values()].flat().map(rated => rated.player);
            assert.equal(players.length, 11, `${side} ${kind}`);
            assert.equal(new Set(players.map(p => p.playerId)).size, 11, `${side} ${kind} repeats a Player`);
            assert.ok(players.every(p => p.teamId === side));
            for (const [position, count] of Object.entries(counts))
              assert.equal(lineup.get(position as never)?.length, count);
            if (lineup.has('OL'))
              assert.ok(
                players.some(p => p.detailedPosition === 'C'),
                `${side} ${kind} has no C`,
              );
          }
        }
  }
});

test('Depth Charts rank every Player at each position by its rating, own position first', () => {
  const { personnel } = prepare('LAR', 'DET');
  const chart = personnel.depthCharts.get('LAR' as TeamId);
  const linemen = chart?.get('DL') ?? [];
  assert.ok(
    linemen.some(rated => rated.player.playerName === 'Aaron Donald'),
    'every Player starts healthy',
  );
  const own = linemen.filter(rated => rated.position === 'DL');
  assert.deepEqual(linemen.slice(0, own.length), own, 'own position first');
  assert.ok(own.every((rated, i) => i === 0 || (own[i - 1]?.positionRatings.DL ?? 0) >= rated.positionRatings.DL));
});

function receiverSnaps(personnel: FieldPersonnel, team: TeamId, opponent: TeamId, options: { tire: boolean }) {
  const random = createRandom(7);
  const snaps = new Map<string, number>();
  const fills = 10_000;
  for (let play = 0; play < fills; play++) {
    const onField = personnel.fill('normal', team, opponent, random);
    for (const rated of onField.offense.get('WR') ?? [])
      snaps.set(rated.player.playerId, (snaps.get(rated.player.playerId) ?? 0) + 1);
    if (options.tire) personnel.afterPlay(onField);
  }
  const order = (personnel.depthCharts.get(team)?.get('WR') ?? []).map(rated => rated.player.playerId);
  return order.map(id => (snaps.get(id) ?? 0) / fills);
}

test('higher-rated receivers play more snaps as Players tire', () => {
  const { personnel } = prepare('CIN', 'TB');
  const shares = receiverSnaps(personnel, 'CIN' as TeamId, 'TB' as TeamId, { tire: true });
  assert.ok((shares[0] ?? 0) > (shares[3] ?? 0), `top WR ${shares[0]} against fourth ${shares[3]}`);
  assert.ok((shares[1] ?? 0) > (shares[4] ?? 0));
});

test('receiverRestShare holds a fully rested top WR out of a share of his snaps', () => {
  const rested = (share: number) =>
    receiverSnaps(prepare('CIN', 'TB', share).personnel, 'CIN' as TeamId, 'TB' as TeamId, { tire: false })[0];
  const atDefault = rested(0.25) ?? 0;
  assert.ok(Math.abs(atDefault - 0.75) < 0.02, `top WR played ${atDefault}`);
  assert.equal(rested(0), 1);
});

test("Team Ratings come from each Team's own starters and favor the home Team slightly", () => {
  const home = prepare('CIN', 'TB').ratings.get('CIN' as TeamId);
  const away = prepare('TB', 'CIN').ratings.get('CIN' as TeamId);
  assert.ok(home && away);
  for (const [name, value] of Object.entries(home)) {
    assert.ok(value > 0 && value < 1.2, `${name} ${value}`);
    if (name !== 'receiving') assert.ok(value > away[name as keyof typeof away], `${name} home advantage`);
  }
});

test('an injured Player leaves the Players on Field unless no healthy Player is left at his Detailed Position', () => {
  const { personnel } = prepare('LAR', 'DET');
  const team = 'LAR' as TeamId;
  const quarterbacks = personnel.depthCharts.get(team)?.get('QB') ?? [];
  const starter = quarterbacks[0]?.player.playerId;
  assert.ok(starter);
  const quarterback = () => personnel.fill('normal', team, 'DET' as TeamId, createRandom(1)).offense.get('QB')?.[0];
  assert.equal(quarterback()?.player.playerId, starter);
  personnel.injure(starter, 9);
  assert.notEqual(quarterback()?.player.playerId, starter);
  // Only a QB may take the snap, so an injured QB comes back before a healthy Player of another position moves up:
  // the one closest to returning.
  const all = quarterbacks.filter(rated => rated.player.detailedPosition === 'QB').map(rated => rated.player.playerId);
  for (const playerId of all) if (playerId !== starter) personnel.injure(playerId, 12);
  assert.equal(quarterback()?.player.playerId, starter);
});

test('Players out before the Game are off the Players on Field, unless one must snap, play quarterback, or kick', () => {
  const team = 'LAR' as TeamId;
  const roster = data.players.filter(p => p.teamId === team);
  const ids = (position: string) =>
    roster.filter(p => p.detailedPosition === position).map(p => p.playerId as PlayerId);
  const [first, second, ...others] = ids('QB');
  assert.ok(first && second, 'LAR has two QBs');
  const kickers = [...ids('K'), ...ids('P')];
  const receivers = ids('WR');
  // Every QB and kicker is out; the QB returning first (Week 6, then by Player ID) and the kicker returning first fill in.
  const out = new Map<PlayerId, number>([
    [first, 8],
    [second, 6],
    ...others.map(id => [id, 6] as [PlayerId, number]),
    ...kickers.map((id, index) => [id, 10 - index] as [PlayerId, number]),
    ...receivers.map(id => [id, 7] as [PlayerId, number]),
  ]);
  const { personnel, ratings } = preparePersonnel({
    homeTeamId: team,
    rosters: rosters(team, 'DET' as TeamId),
    receiverRestShare: 0.25,
    out,
  });
  assert.ok(ratings.get(team));
  const random = createRandom(3);
  const expectedQb = [second, ...others].sort()[0];
  for (let draw = 0; draw < 50; draw++) {
    const offense = personnel.fill('normal', team, 'DET' as TeamId, random).offense;
    assert.equal(offense.get('QB')?.[0]?.player.playerId, expectedQb);
    for (const rated of [...offense.values()].flat())
      if (rated.player.detailedPosition !== 'QB')
        assert.ok(!out.has(rated.player.playerId), `${rated.player.playerId} plays while out`);
  }
  const kick = personnel.fill('fieldGoal', team, 'DET' as TeamId, random).offense.get('K')?.[0];
  assert.equal(kick?.player.playerId, kickers.at(-1));
});

test('the top healthy center is held for the line, so a TE shortage never puts him in two spots', () => {
  const { personnel } = prepare('PIT', 'ATL');
  const team = 'PIT' as TeamId;
  const ends = personnel.depthCharts.get(team)?.get('TE') ?? [];
  const firstCenter = ends.findIndex(rated => rated.player.detailedPosition === 'C');
  assert.ok(firstCenter > 0, 'the TE Depth Chart ranks a center behind the ends');
  const center = personnel.depthCharts
    .get(team)
    ?.get('OL')
    ?.find(rated => rated.player.detailedPosition === 'C')?.player.playerId;
  assert.equal(ends[firstCenter]?.player.playerId, center, "the TE chart's first center is the line's top center");
  // Everyone ranked above the first center at TE is hurt, so that center is the top healthy TE.
  for (const rated of ends.slice(0, firstCenter)) personnel.injure(rated.player.playerId, 9);
  const random = createRandom(1);
  for (let draw = 0; draw < 20; draw++) {
    const offense = personnel.fill('normal', team, 'ATL' as TeamId, random).offense;
    const players = [...offense.values()].flat().map(rated => rated.player.playerId);
    assert.equal(new Set(players).size, 11, `draw ${draw} repeats a Player`);
    assert.equal(offense.get('OL')?.[0]?.player.playerId, center, 'the center snaps');
    assert.ok(!offense.get('TE')?.some(rated => rated.player.playerId === center), 'the center is not at TE');
  }
});

test('the last healthy lineman snaps even when every tight end is hurt', () => {
  const { personnel } = prepare('PIT', 'ATL');
  const team = 'PIT' as TeamId;
  const depth = personnel.depthCharts.get(team)?.get('TE') ?? [];
  const snapper = depth.find(r => r.position === 'OL' && r.player.detailedPosition !== 'C');
  assert.ok(snapper);
  for (const rated of depth)
    if (rated !== snapper && (rated.position === 'OL' || depth.indexOf(rated) < depth.indexOf(snapper)))
      personnel.injure(rated.player.playerId, 9);
  const offense = personnel.fill('normal', team, 'ATL' as TeamId, createRandom(1)).offense;
  assert.equal(offense.get('OL')?.[0]?.player.playerId, snapper.player.playerId);
});

test('primary returners persist by role, except for TE substitutions and injuries', () => {
  const team = 'DET' as TeamId;
  const opponent = 'ATL' as TeamId;
  for (const [kind, role] of [
    ['kickoff', 'KR'],
    ['punt', 'PR'],
  ] as const) {
    const { personnel } = prepare(team, opponent);
    const chart = personnel.depthCharts.get(team);
    assert.ok(chart);
    const random = createRandom(55);
    function primary(draw: number) {
      const player = personnel.fill(kind, opponent, team, { ...random, next: () => draw }).defense.get(role)?.[0];
      assert.ok(player);
      return player;
    }
    const first = primary(0.5);
    assert.notEqual(first, chart.get('RB')?.[0]);
    assert.notEqual(first, chart.get('WR')?.[0]);
    assert.notEqual(first.position, 'QB');
    if (role === 'KR') assert.equal(primary(0).position, 'TE');
    assert.equal(primary(0.9), first);
    personnel.injure(first.player.playerId, 2);
    const replacement = primary(0.5);
    assert.notEqual(replacement, first);
    assert.equal(primary(0.9), replacement);
  }
});
