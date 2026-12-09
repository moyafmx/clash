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
/** Depth Positions whose Player must have a given Detailed Position: the quarterback takes the snap, a K or P kicks. */
const ELIGIBLE: Partial<Record<DepthPosition, (rated: RatedPlayer) => boolean>> = {
  QB: rated => rated.player.detailedPosition === 'QB',
  K: isSpecialist,
  P: isSpecialist,
};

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
  readonly depthCharts: ReadonlyMap<TeamId, DepthChart>;
  readonly #receiverRestShare: number;
  /** From 0 (exhausted) to 1 (fully rested). */
  readonly #energy = new Map<PlayerId, number>();
  readonly #everyone: readonly PlayerId[];
  /** Players hurt in this Game, off the Depth Chart unless no healthy Player is left at a position. */
  readonly #injured = new Set<PlayerId>();

  constructor(options: { depthCharts: ReadonlyMap<TeamId, DepthChart>; receiverRestShare: number }) {
    this.depthCharts = options.depthCharts;
    this.#receiverRestShare = options.receiverRestShare;
    this.#everyone = [...new Set([...options.depthCharts.values()].flatMap(chart => [...chart.values()].flat()))].map(
      rated => rated.player.playerId,
    );
  }

  energy(playerId: PlayerId): number {
    return this.#energy.get(playerId) ?? 1;
  }

  /** The Player is hurt and leaves the Game: the next Player at each of his positions moves up. */
  injure(playerId: PlayerId): void {
    this.#injured.add(playerId);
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

  #fillSide(counts: Formation['offense'], team: TeamId, random?: Random): Lineup {
    const chart = this.depthCharts.get(team);
    if (!chart) throw new RangeError(`No Depth Chart for ${team}`);
    const used = new Set<PlayerId>();
    const lineup = new Map<DepthPosition, RatedPlayer[]>();
    for (const [position, count = 0] of Object.entries(counts) as [DepthPosition, number | undefined][]) {
      const depth = chart.get(position) ?? [];
      const players: RatedPlayer[] = [];
      const take = (rated: RatedPlayer) => {
        players.push(rated);
        used.add(rated.player.playerId);
      };
      // Clash requires a C to snap on scrimmage Plays, so every line starts with the top healthy center.
      const healthy = depth.filter(rated => !this.#injured.has(rated.player.playerId));
      // An injured center comes back when no healthy one is left.
      const isCenter = (rated: RatedPlayer) => rated.player.detailedPosition === 'C';
      const center = position === 'OL' && (healthy.find(isCenter) ?? depth.find(isCenter));
      if (center && count > 0) take(center);
      // The lower WR odds let the lower receivers play; without them only the top three would.
      const odds = position === 'WR' ? 1 - this.#receiverRestShare : 1;
      if (random && FATIGUE_POSITIONS.has(position))
        for (const rated of healthy) {
          if (players.length >= count) break;
          if (used.has(rated.player.playerId)) continue;
          if (random.next() < odds * fatigue(this.energy(rated.player.playerId))) take(rated);
        }
      // An injured Player comes back only when no healthy Player is left at the position. For the snap and the
      // kick, the position is the Detailed Position the Rulebook requires there.
      const eligible = ELIGIBLE[position];
      const ranked = eligible
        ? [...healthy.filter(eligible), ...depth.filter(eligible), ...healthy, ...depth]
        : [...healthy, ...depth];
      for (const rated of ranked) {
        if (players.length >= count) break;
        if (!used.has(rated.player.playerId)) take(rated);
      }
      if (players.length < count) throw new RangeError(`${team} cannot fill ${count} ${position}`);
      lineup.set(position, players);
    }
    return lineup;
  }
}
