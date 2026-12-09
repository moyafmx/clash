// Personnel: Player composites and position ratings, Depth Charts, Formations, Players on Field, and
// Team Ratings and On-Field Ratings.
// Internals live in src/personnel/: composites, depth-chart, formations, players-on-field, team-ratings.
import type { Player, PlayerId, TeamId } from './football-entities.ts';
import { depthChart, HOME_FIELD_FACTOR, ratePlayer } from './personnel/depth-chart.ts';
import { FieldPersonnel } from './personnel/players-on-field.ts';
import { type TeamRatings, teamRatings } from './personnel/team-ratings.ts';

export type { CompositeName, DepthPosition } from './personnel/composites.ts';
export type { RatedPlayer } from './personnel/depth-chart.ts';
export type { FormationKind } from './personnel/formations.ts';
export type { Lineup, PlayersOnField } from './personnel/players-on-field.ts';
export { at, FieldPersonnel, fatigue, longSnapper } from './personnel/players-on-field.ts';
export type { TeamRatings } from './personnel/team-ratings.ts';
export { teamRatings } from './personnel/team-ratings.ts';

/**
 * Pre-game personnel for one Game: each Team's Depth Chart with home-field-scaled composites, the Players on Field
 * state, and each Team's Team Ratings from its own starters. `out` holds the Players out with an injury for this Game,
 * each with the last Week he is out.
 */
export function preparePersonnel(input: {
  homeTeamId: TeamId;
  rosters: ReadonlyMap<TeamId, readonly Player[]>;
  receiverRestShare: number;
  out?: ReadonlyMap<PlayerId, number>;
}): { personnel: FieldPersonnel; ratings: ReadonlyMap<TeamId, TeamRatings> } {
  const depthCharts = new Map(
    [...input.rosters].map(([team, roster]) => {
      const factor = team === input.homeTeamId ? HOME_FIELD_FACTOR : 1 / HOME_FIELD_FACTOR;
      return [team, depthChart(roster.map(player => ratePlayer(player, factor)))];
    }),
  );
  const personnel = new FieldPersonnel({
    depthCharts,
    receiverRestShare: input.receiverRestShare,
    out: input.out ?? new Map(),
  });
  const ratings = new Map(
    [...input.rosters.keys()].map(team => [team, teamRatings(personnel.starters(team))] as const),
  );
  return { personnel, ratings };
}
