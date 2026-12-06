/** Named Player fouls and the explicit side of unnamed Team fouls. */
export const foulNames = Object.freeze({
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

export type FoulName = keyof typeof foulNames;
/** `kickEndOrFoulSpot`: a receiving-team foul during a Punt, enforced from the end of the kick or the foul spot (9-5-1). */
export type EnforcementSpot = 'scrimmage' | 'spotFoul' | 'tackOn' | 'kickEndOrFoulSpot';
export type EventDetails = FoulName | EnforcementSpot;

export function isFoulName(value: unknown): value is FoulName {
  return typeof value === 'string' && Object.hasOwn(foulNames, value);
}
export function isEnforcementSpot(value: unknown): value is EnforcementSpot {
  return value === 'scrimmage' || value === 'spotFoul' || value === 'tackOn' || value === 'kickEndOrFoulSpot';
}
