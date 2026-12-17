import type { Event, TeamId } from './football-entities.ts';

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

export function isFoulName(value: unknown): value is FoulName {
  return typeof value === 'string' && Object.hasOwn(foulNames, value);
}
export function isEnforcementSpot(value: unknown): value is EnforcementSpot {
  return value === 'scrimmage' || value === 'spotFoul' || value === 'tackOn' || value === 'kickEndOrFoulSpot';
}

/** One accepted foul: the Event accepting it, the flag it accepts, and the Team that committed it. */
export interface AcceptedFoul {
  accepted: Event;
  flag: Event;
  teamId: TeamId;
}

/**
 * The accepted fouls in these Events, in order. Each accepts a flag of its own Play or, on a separate enforcement
 * Play, of the Play before; of two flags, the one against the Team the yardage penalizes.
 */
export function acceptedFouls(
  events: readonly Event[],
  isPenaltyPlay: (playId: number) => boolean,
  other: (teamId: TeamId) => TeamId,
): AcceptedFoul[] {
  const flagTeam = (flag: Event): TeamId => {
    if (flag.mainPlayerId !== null) return flag.possessionTeamId;
    if (flag.relatedPlayerId !== null && flag.relatedPlayerTeamId !== null) return flag.relatedPlayerTeamId;
    return isFoulName(flag.eventDetails) && foulNames[flag.eventDetails] === 'defense'
      ? other(flag.possessionTeamId)
      : flag.possessionTeamId;
  };
  const flagsOf = (playId: number) =>
    events
      .filter(event => event.playId === playId && event.isRecorded && event.eventName === 'flag')
      .sort((a, b) => a.eventOrder - b.eventOrder);
  return events
    .filter(event => event.isRecorded && event.eventName === 'penaltyAccepted')
    .sort((a, b) => a.playId - b.playId || a.eventOrder - b.eventOrder)
    .map(accepted => {
      const own = flagsOf(accepted.playId);
      const flags = own.length || !isPenaltyPlay(accepted.playId) ? own : flagsOf(accepted.playId - 1);
      const yards = accepted.eventYards ?? 0;
      const penalizedTeam = yards < 0 ? accepted.possessionTeamId : other(accepted.possessionTeamId);
      const flag =
        flags.length === 1 || yards === 0 ? flags[0] : flags.find(candidate => flagTeam(candidate) === penalizedTeam);
      if (!flag) throw new RangeError('Accepted penalty has no matching flag');
      return { accepted, flag, teamId: flagTeam(flag) };
    });
}
