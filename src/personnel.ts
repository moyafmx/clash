// Personnel: Player composites and position ratings, Depth Charts, Formations, Players on Field, and Team Ratings.
// Internals live in src/personnel/: composites, depth-chart, formations, players-on-field, team-ratings.
import type { Player, TeamId } from './football-entities.ts';
import { depthChart, HOME_FIELD_FACTOR, ratePlayer } from './personnel/depth-chart.ts';
import { FieldPersonnel } from './personnel/players-on-field.ts';
import { type TeamRatings, teamRatings } from './personnel/team-ratings.ts';

export type { CompositeName, Composites, DepthPosition } from './personnel/composites.ts';
export type { DepthChart, RatedPlayer } from './personnel/depth-chart.ts';
export { depthChart, ratePlayer } from './personnel/depth-chart.ts';
export type { Formation, FormationKind } from './personnel/formations.ts';
export { formations } from './personnel/formations.ts';
export type { Lineup, PlayersOnField } from './personnel/players-on-field.ts';
export { at, FieldPersonnel, longSnapper } from './personnel/players-on-field.ts';
export type { TeamRatings } from './personnel/team-ratings.ts';
export { teamRatings } from './personnel/team-ratings.ts';

/**
 * Pre-game personnel for one Game: each Team's Depth Chart with home-field-scaled composites, the Players on Field
 * state, and each Team's Team Ratings from its starters, offense against the opponent's starters.
 */
export function preparePersonnel(input: {
  homeTeamId: TeamId;
  rosters: ReadonlyMap<TeamId, readonly Player[]>;
  receiverRestShare: number;
}): { personnel: FieldPersonnel; ratings: ReadonlyMap<TeamId, TeamRatings> } {
  const depthCharts = new Map(
    [...input.rosters].map(([team, roster]) => {
      const factor = team === input.homeTeamId ? HOME_FIELD_FACTOR : 1 / HOME_FIELD_FACTOR;
      return [team, depthChart(roster.map(player => ratePlayer(player, factor)))];
    }),
  );
  const personnel = new FieldPersonnel({ depthCharts, receiverRestShare: input.receiverRestShare });
  const [first, second] = [...input.rosters.keys()] as [TeamId, TeamId];
  const ratings = new Map<TeamId, TeamRatings>();
  for (const [offense, defense] of [
    [first, second],
    [second, first],
  ] as const) {
    const asOffense = teamRatings(personnel.starters(offense, defense));
    const asDefense = teamRatings(personnel.starters(defense, offense));
    ratings.set(offense, {
      receiving: asOffense.receiving,
      rushing: asOffense.rushing,
      passBlocking: asOffense.passBlocking,
      runBlocking: asOffense.runBlocking,
      passRushing: asDefense.passRushing,
      runStopping: asDefense.runStopping,
      passCoverage: asDefense.passCoverage,
      tackling: asDefense.tackling,
    });
  }
  return { personnel, ratings };
}
