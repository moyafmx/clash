// Injury types: the injury Event's Event Details, with how often each causes time loss and how long it lasts.
// From observed NFL injuries, 2019 to 2026 (clash_injury_types_observed.csv): `weight` is time_loss_injury_count and
// `meanGames` is mean_games_missed_if_time_loss. "Not specified" has no time-loss entries and is left out.

export const injuryTypes = Object.freeze({
  Knee: { weight: 1400, meanGames: 3.761429 },
  Ankle: { weight: 1161, meanGames: 3.030146 },
  Shoulder: { weight: 578, meanGames: 3.140138 },
  'Hip & groin': { weight: 608, meanGames: 2.9375 },
  Hamstring: { weight: 1025, meanGames: 2.97561 },
  'Foot & toe': { weight: 442, meanGames: 3.674208 },
  'Head & face': { weight: 726, meanGames: 2.139118 },
  'Wrist & hand': { weight: 313, meanGames: 2.932907 },
  Back: { weight: 269, meanGames: 3.6171 },
  'Lower leg': { weight: 364, meanGames: 3.024725 },
  'Chest & ribs': { weight: 278, meanGames: 2.938849 },
  Thigh: { weight: 261, meanGames: 2.961686 },
  Neck: { weight: 252, meanGames: 3.166667 },
  'Arm & elbow': { weight: 206, meanGames: 3.781553 },
  'Abdomen & core': { weight: 123, meanGames: 2.869919 },
  Achilles: { weight: 59, meanGames: 5.305085 },
  Other: { weight: 2, meanGames: 3 },
} satisfies Record<string, { weight: number; meanGames: number }>);

export type InjuryType = keyof typeof injuryTypes;

export function isInjuryType(value: unknown): value is InjuryType {
  return typeof value === 'string' && Object.hasOwn(injuryTypes, value);
}
