// Fills a Formation from both Depth Charts, with GameSim's fatigue rolls, and tracks each Player's energy.
import type { PlayerId, TeamId } from '../football-entities.ts';
import type { Random } from '../random.ts';
import type { DepthPosition } from './composites.ts';
import type { DepthChart, RatedPlayer } from './depth-chart.ts';
import { type Formation, type FormationKind, formations } from './formations.ts';

/** One side's Players on Field by Depth Position. */
export type Lineup = ReadonlyMap<DepthPosition, readonly RatedPlayer[]>;
export interface PlayersOnField {
  formation: Formation;
  offense: Lineup;
  defense: Lineup;
}

/** GameSim's fatigue: a rested Player plays at full strength, a tired one less, never below 0.05. */
export const fatigue = (energy: number) => Math.min(1, energy + 0.05);

const FATIGUE_POSITIONS: ReadonlySet<DepthPosition> = new Set(['RB', 'WR', 'TE', 'DL', 'LB', 'CB', 'S']);

/** The Players at a Depth Position, which the Formation guarantees. */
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

  fill(kind: FormationKind, offense: TeamId, defense: TeamId, random: Random): PlayersOnField {
    const choices = formations[kind];
    const formation = choices[random.int(0, choices.length - 1)] as Formation;
    return {
      formation,
      offense: this.#fillSide(formation.offense, offense, random),
      defense: this.#fillSide(formation.defense, defense, random),
    };
  }

  /** The starters, with no fatigue rolls: the top healthy Players of a normal Formation. */
  starters(offense: TeamId, defense: TeamId): PlayersOnField {
    const formation = formations.normal[0] as Formation;
    return {
      formation,
      offense: this.#fillSide(formation.offense, offense),
      defense: this.#fillSide(formation.defense, defense),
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
      const center = position === 'OL' && depth.find(rated => rated.player.detailedPosition === 'C');
      if (center && count > 0) take(center);
      // GameSim needed the lower WR odds; without them only the top three receivers played.
      const odds = position === 'WR' ? 1 - this.#receiverRestShare : 1;
      if (random && FATIGUE_POSITIONS.has(position))
        for (const rated of depth) {
          if (players.length >= count) break;
          if (used.has(rated.player.playerId)) continue;
          if (random.next() < odds * fatigue(this.energy(rated.player.playerId))) take(rated);
        }
      for (const rated of depth) {
        if (players.length >= count) break;
        if (!used.has(rated.player.playerId)) take(rated);
      }
      if (players.length < count) throw new RangeError(`${team} cannot fill ${count} ${position}`);
      lineup.set(position, players);
    }
    return lineup;
  }
}
