import { fatigue } from '../personnel.ts';
import type { ActionContext } from './action.ts';

// Neutral, rested 2026 starters, averaged over all 32 Teams by Formation.
// Counts are eligible NFL blockers by position, 2021–25 regular seasons.
const units = {
  fieldGoal: { rush: 0.537161, protection: 0.6080118, counts: { DL: 103, LB: 12, S: 26 } },
  punt: { rush: 0.5159625, protection: 0.5986849, counts: { DL: 10, LB: 18, S: 14 } },
} as const;
// The first 20 Seasons yielded 951 blocks against 826.8 expected across all
// attempts. Center the in-game matchup distribution before applying the limits.
const LEAGUE_ADJUSTMENT = 1.15;
const SLOPE = 5;
const MIN_MULTIPLIER = 0.5;
const MAX_MULTIPLIER = 2;

export function blockChance(context: ActionContext, kind: keyof typeof units, base: number) {
  const unit = units[kind];
  const defenders = (['DL', 'LB', 'S'] as const).flatMap(p => context.defense.lineup.get(p) ?? []);
  const protectors = (['OL', 'RB'] as const).flatMap(p => context.offense.lineup.get(p) ?? []);
  const rush =
    defenders.reduce((sum, p) => sum + p.composites.passRushing * fatigue(context.energy(p.player.playerId)), 0) /
    defenders.length;
  const protection =
    protectors.reduce((sum, p) => sum + p.composites.passBlocking * fatigue(context.energy(p.player.playerId)), 0) /
    protectors.length;
  const advantage = rush - unit.rush - (protection - unit.protection);
  return base * Math.min(MAX_MULTIPLIER, Math.max(MIN_MULTIPLIER, 2 ** (SLOPE * advantage) / LEAGUE_ADJUSTMENT));
}

export function blocker(context: ActionContext, kind: keyof typeof units) {
  const candidates = (['DL', 'LB', 'S'] as const).flatMap(position => {
    const players = context.defense.lineup.get(position) ?? [];
    return players.map(player => {
      const share = units[kind].counts[position] / players.length;
      const ability =
        0.6 * player.composites.passRushing +
        0.4 * (kind === 'punt' ? player.composites.speed : player.player.baseRatings.hgt / 100);
      return { player, share, weight: share * ability * fatigue(context.energy(player.player.playerId)) };
    });
  });
  const weighted = candidates.some(c => c.weight > 0);
  return context.random.choice(candidates, c => (weighted ? c.weight : c.share)).player;
}
