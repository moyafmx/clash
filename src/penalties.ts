/** Named Player fouls and the explicit side of unnamed Team fouls. */
export const foulTypes = Object.freeze({
  holding: 'player',
  passInterference: 'player',
  unnecessaryRoughness: 'player',
  illegalBlockInTheBack: 'player',
  roughingThePasser: 'player',
  illegalUseOfHands: 'player',
  faceMask: 'player',
  illegalContact: 'player',
  falseStart: 'player',
  neutralZoneInfraction: 'player',
  offsides: 'player',
  illegalMotion: 'player',
  delayOfGame: 'player',
  tooManyMenOnField: 'player',
  illegalFormation: 'player',
  unsportsmanlikeConduct: 'player',
  ineligibleReceiverDownfield: 'player',
  ineligibleKickingPlayerDownfield: 'player',
  illegalBlock: 'player',
  illegalSubstitution: 'player',
  illegalTouching: 'player',
  offensiveDelayOfGame: 'offense',
  defensiveDelayOfGame: 'defense',
  offensiveTooManyMenOnField: 'offense',
  defensiveTooManyMenOnField: 'defense',
  offensiveIllegalFormation: 'offense',
} satisfies Record<string, 'player' | 'offense' | 'defense'>);

export type FoulType = keyof typeof foulTypes;
export type EnforcementSpot = 'scrimmage' | 'spotFoul' | 'tackOn';
export type EventDetails = FoulType | EnforcementSpot;
export const supportedFoulTypes = Object.freeze(Object.keys(foulTypes));
export const teamFoulTypes = Object.freeze(
  supportedFoulTypes.filter(name => isFoulType(name) && foulTypes[name] !== 'player'),
);

export function isFoulType(value: unknown): value is FoulType {
  return typeof value === 'string' && Object.hasOwn(foulTypes, value);
}
export function isEnforcementSpot(value: unknown): value is EnforcementSpot {
  return value === 'scrimmage' || value === 'spotFoul' || value === 'tackOn';
}
