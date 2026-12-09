import type { Player } from '../football-entities.ts';
import { type Composites, composites, type DepthPosition, depthPositions, positionRating } from './composites.ts';

/** A Player with the ratings the simulation reads, fixed for one Game. */
export interface RatedPlayer {
  player: Player;
  /** The Depth Position of the Player's own Detailed Position. */
  position: DepthPosition;
  /** Composites, scaled by the home-field factor except endurance. */
  composites: Composites;
  /** Ratings at each Depth Position, from the base composites without the home-field factor. */
  positionRatings: Readonly<Record<DepthPosition, number>>;
}

export type DepthChart = ReadonlyMap<DepthPosition, readonly RatedPlayer[]>;

const OWN_POSITION: Record<Player['detailedPosition'], DepthPosition> = {
  QB: 'QB',
  RB: 'RB',
  WR: 'WR',
  TE: 'TE',
  LT: 'OL',
  LG: 'OL',
  C: 'OL',
  RG: 'OL',
  RT: 'OL',
  LS: 'OL',
  DE: 'DL',
  DT: 'DL',
  NT: 'DL',
  LB: 'LB',
  CB: 'CB',
  FS: 'S',
  SS: 'S',
  K: 'K',
  P: 'P',
};

/** Home composites rise by 1%, and away ones fall by the same factor. */
export const HOME_FIELD_FACTOR = 1.01;

export function ratePlayer(player: Player, factor: number): RatedPlayer {
  const position = OWN_POSITION[player.detailedPosition];
  const base = composites(player.baseRatings);
  const scaled = Object.fromEntries(
    Object.entries(base).map(([name, value]) => [name, name === 'endurance' ? value : value * factor]),
  ) as unknown as Composites;
  return {
    player,
    position,
    composites: scaled,
    positionRatings: Object.fromEntries(
      depthPositions.map(slot => [slot, positionRating(base, slot, position)]),
    ) as Record<DepthPosition, number>,
  };
}

/**
 * Each Depth Position lists the Team's Players: those who play it first, then everyone else as fallbacks,
 * each group by position rating. Return roles have no own players, so every Player is ranked on rating alone.
 * The ranking includes injured Players, but the Players on Field treat them as off the Depth Chart, using one only when
 * no healthy Player can snap, play quarterback, or kick.
 */
export function depthChart(roster: readonly RatedPlayer[]): DepthChart {
  return new Map(
    depthPositions.map(slot => {
      const own = (rated: RatedPlayer) => (rated.position === slot ? 0 : 1);
      const ordered = [...roster].sort(
        (a, b) =>
          own(a) - own(b) ||
          b.positionRatings[slot] - a.positionRatings[slot] ||
          a.player.playerId.localeCompare(b.player.playerId),
      );
      return [slot, ordered];
    }),
  );
}
