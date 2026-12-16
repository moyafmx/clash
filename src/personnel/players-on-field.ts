// Fills a Formation from both Depth Charts, with fatigue rolls, and tracks each Player's energy.
import type { PlayerId, TeamId } from '../football-entities.ts';
import type { Random } from '../random.ts';
import type { DepthPosition } from './composites.ts';
import type { DepthChart, RatedPlayer } from './depth-chart.ts';
import { BASE_FORMATION, type Formation, type FormationKind, formations } from './formations.ts';

/** One side's Players on Field by Depth Position. */
export type Lineup = ReadonlyMap<DepthPosition, readonly RatedPlayer[]>;
export interface PlayersOnField {
  formation: Formation;
  offense: Lineup;
  defense: Lineup;
}

/** Fatigue: a rested Player plays at full strength, a tired one less, never below 0.05. */
export const fatigue = (energy: number) => Math.min(1, energy + 0.05);

const isSpecialist = (rated: RatedPlayer) => ['K', 'P'].includes(rated.player.detailedPosition);
/**
 * Depth Positions whose Player must have a given Detailed Position: the quarterback takes the snap, a K or P kicks.
 * With no healthy Player for one, an injured Player fills it. Any lineman may snap, so the line takes no injured Player.
 */
const ELIGIBLE: Partial<Record<DepthPosition, (rated: RatedPlayer) => boolean>> = {
  QB: rated => rated.player.detailedPosition === 'QB',
  K: isSpecialist,
  P: isSpecialist,
};

/** Every side of every Formation puts 11 distinct Players on the field. */
const PLAYERS_PER_SIDE = 11;

const FATIGUE_POSITIONS: ReadonlySet<DepthPosition> = new Set(['RB', 'WR', 'TE', 'DL', 'LB', 'CB', 'S']);

/** The Player at `index` among those at a Depth Position, which the Formation guarantees. */
export function at(lineup: Lineup, position: DepthPosition, index = 0): RatedPlayer {
  const rated = lineup.get(position)?.[index];
  if (!rated) throw new RangeError(`No ${position} ${index + 1} on the field`);
  return rated;
}

/** The snapper on a kick: a long snapper, else a center, else any lineman. Seed rosters have no long snappers. */
export function longSnapper(lineup: Lineup): RatedPlayer {
  const linemen = lineup.get('OL') ?? [];
  const snapper =
    linemen.find(rated => rated.player.detailedPosition === 'LS') ??
    linemen.find(rated => rated.player.detailedPosition === 'C') ??
    linemen[0];
  if (!snapper) throw new RangeError('No lineman on the field to snap');
  return snapper;
}

export class FieldPersonnel {
  readonly #returners = new Map<string, RatedPlayer>();
  readonly depthCharts: ReadonlyMap<TeamId, DepthChart>;
  readonly #receiverRestShare: number;
  /** From 0 (exhausted) to 1 (fully rested). */
  readonly #energy = new Map<PlayerId, number>();
  readonly #everyone: readonly PlayerId[];
  /**
   * Players out with an injury, from earlier Weeks or this Game, each with the last Week he is out. They play only
   * when no healthy Player can snap, play quarterback, or kick, the one closest to returning first.
   */
  readonly #injured: Map<PlayerId, number>;

  constructor(options: {
    depthCharts: ReadonlyMap<TeamId, DepthChart>;
    receiverRestShare: number;
    out?: ReadonlyMap<PlayerId, number>;
  }) {
    this.depthCharts = options.depthCharts;
    this.#injured = new Map(options.out);
    this.#receiverRestShare = options.receiverRestShare;
    this.#everyone = [...new Set([...options.depthCharts.values()].flatMap(chart => [...chart.values()].flat()))].map(
      rated => rated.player.playerId,
    );
  }

  energy(playerId: PlayerId): number {
    return this.#energy.get(playerId) ?? 1;
  }

  /** The Player is hurt and leaves the Game, out through `injuryWeekEnd`: the next Player at each position moves up. */
  injure(playerId: PlayerId, injuryWeekEnd: number): void {
    this.#injured.set(playerId, Math.max(injuryWeekEnd, this.#injured.get(playerId) ?? injuryWeekEnd));
  }

  /** The first Player for a snap, quarterback, or kick role: the top healthy one, else the injured one returning first. */
  lead(team: TeamId, position: 'QB' | 'K'): RatedPlayer {
    const depth = this.depthCharts.get(team)?.get(position) ?? [];
    const eligible = ELIGIBLE[position];
    const rated = eligible && this.#ranked(depth, eligible)[0];
    if (!rated) throw new RangeError(`${team} has no ${position}`);
    return rated;
  }

  /** Healthy Players in Depth Chart order, then injured ones by return Week and Player ID. */
  #ranked(depth: readonly RatedPlayer[], eligible: (rated: RatedPlayer) => boolean): RatedPlayer[] {
    const healthy = depth.filter(rated => eligible(rated) && !this.#injured.has(rated.player.playerId));
    const injured = depth
      .filter(rated => eligible(rated) && this.#injured.has(rated.player.playerId))
      .sort(
        (a, b) =>
          (this.#injured.get(a.player.playerId) ?? 0) - (this.#injured.get(b.player.playerId) ?? 0) ||
          a.player.playerId.localeCompare(b.player.playerId),
      );
    return [...healthy, ...injured];
  }

  fill(kind: FormationKind, offense: TeamId, defense: TeamId, random: Random): PlayersOnField {
    const formation = random.choice(formations[kind]);
    return {
      formation,
      offense: this.#fillSide(formation.offense, offense, random),
      defense: this.#fillSide(formation.defense, defense, random),
    };
  }

  /** One Team's starters on both sides, with no fatigue rolls: the top healthy Players of a normal Formation. */
  starters(team: TeamId): PlayersOnField {
    return {
      formation: BASE_FORMATION,
      offense: this.#fillSide(BASE_FORMATION.offense, team),
      defense: this.#fillSide(BASE_FORMATION.defense, team),
    };
  }

  /** After a Play, Players on Field tire by their endurance and everyone else rests. */
  afterPlay(onField: PlayersOnField): void {
    const playing = new Set<PlayerId>();
    for (const lineup of [onField.offense, onField.defense])
      for (const players of lineup.values())
        for (const rated of players) {
          playing.add(rated.player.playerId);
          const energy = this.energy(rated.player.playerId) - 0.08 * (1 - rated.composites.endurance);
          this.#energy.set(rated.player.playerId, Math.max(0, energy));
        }
    for (const playerId of this.#everyone)
      if (!playing.has(playerId)) this.#energy.set(playerId, Math.min(1, this.energy(playerId) + 0.5));
  }

  #primaryReturner(
    team: TeamId,
    role: 'KR' | 'PR',
    chart: DepthChart,
    healthy: readonly RatedPlayer[],
    random: Random,
  ) {
    const key = team + role;
    let primary = this.#returners.get(key);
    if (!primary || !healthy.includes(primary)) {
      // Keep return-rating order in each pool, but use offensive depth to protect starters.
      const pools = [
        { position: 'RB', weight: role === 'KR' ? 43 : 6, players: healthy.filter(p => p.position === 'RB') },
        { position: 'WR', weight: role === 'KR' ? 49 : 84, players: healthy.filter(p => p.position === 'WR') },
        {
          position: 'defense',
          weight: role === 'KR' ? 8 : 10,
          players: healthy.filter(p => ['CB', 'S', 'LB'].includes(p.position)),
        },
      ] as const;
      const available = pools.filter(p => p.players.length > (p.position === 'defense' ? 0 : 1));
      if (!available.length) return healthy.find(p => p.position !== 'QB' && !isSpecialist(p));
      const { position, players } = random.choice(available, pool => pool.weight);
      const depth = position === 'defense' ? [] : (chart.get(position)?.filter(p => players.includes(p)) ?? []);
      const specialist = position === 'WR' && players.find(p => depth.indexOf(p) >= 2);
      primary =
        specialist && random.next() < 0.85
          ? specialist
          : random.choice(players, p => {
              const rank = depth.indexOf(p);
              const usage = position === 'RB' ? [0, 0.6] : [0, 0.1, 0.75];
              return (usage[rank] ?? 1) * Math.max(1, p.positionRatings[role]);
            });
      this.#returners.set(key, primary);
    }
    // A rare TE kickoff return does not replace the game's primary returner.
    if (role === 'KR' && random.next() < 0.002) return healthy.find(p => p.position === 'TE') ?? primary;
    return primary;
  }

  #fillSide(counts: Formation['offense'], team: TeamId, random?: Random): Lineup {
    const chart = this.depthCharts.get(team);
    if (!chart) throw new RangeError(`No Depth Chart for ${team}`);
    const used = new Set<PlayerId>();
    const lineup = new Map<DepthPosition, RatedPlayer[]>();
    // Every line starts with the top healthy center to snap, reserved before any other position is filled so he never
    // also fills another spot, such as TE. With none healthy, the top healthy lineman snaps.
    const linemen =
      (counts.OL ?? 0) > 0
        ? chart.get('OL')?.filter(rated => rated.position === 'OL' && !this.#injured.has(rated.player.playerId))
        : undefined;
    const center = linemen?.find(rated => rated.player.detailedPosition === 'C') ?? linemen?.[0];
    if (center) used.add(center.player.playerId);
    for (const [position, count = 0] of Object.entries(counts) as [DepthPosition, number | undefined][]) {
      const depth = chart.get(position) ?? [];
      const players: RatedPlayer[] = [];
      const take = (rated: RatedPlayer) => {
        players.push(rated);
        used.add(rated.player.playerId);
      };
      const healthy = depth.filter(rated => !this.#injured.has(rated.player.playerId));
      if (position === 'OL' && center) take(center);
      if (random && (position === 'KR' || position === 'PR')) {
        const primary = this.#primaryReturner(team, position, chart, healthy, random);
        if (primary) take(primary);
      }
      // The lower WR odds let the lower receivers play; without them only the top three would.
      const odds = position === 'WR' ? 1 - this.#receiverRestShare : 1;
      if (random && FATIGUE_POSITIONS.has(position))
        for (const rated of healthy) {
          if (players.length >= count) break;
          if (used.has(rated.player.playerId)) continue;
          if (random.next() < odds * fatigue(this.energy(rated.player.playerId))) take(rated);
        }
      // An injured Player plays only to play quarterback or kick, when no healthy Player with the Detailed Position
      // the Rulebook requires there is left.
      const eligible = ELIGIBLE[position];
      const ranked = eligible ? [...this.#ranked(depth, eligible), ...healthy] : healthy;
      for (const rated of ranked) {
        if (players.length >= count) break;
        if (!used.has(rated.player.playerId)) take(rated);
      }
      if (players.length < count) throw new RangeError(`${team} cannot fill ${count} ${position}`);
      lineup.set(position, players);
    }
    const onField = [...lineup.values()].flat().map(rated => rated.player.playerId);
    if (onField.length !== PLAYERS_PER_SIDE || new Set(onField).size !== PLAYERS_PER_SIDE)
      throw new RangeError(`${team} fills ${new Set(onField).size} distinct Players, not ${PLAYERS_PER_SIDE}`);
    return lineup;
  }
}
