import type { TeamId } from '../football-entities.ts';
import type { FoulName } from '../penalties.ts';
import type { EventFacts } from './shape.ts';

export const penaltyEventNames: ReadonlySet<string> = new Set([
  'flag',
  'penaltyAccepted',
  'penaltyDeclined',
  'penaltiesOffset',
]);

/** A flag's fouling Team: a named Player's Team, or the side an unnamed Team foul states. */
export function foulingTeam(
  flag: EventFacts & { eventDetails: unknown },
  opposingTeamOf: (team: TeamId) => TeamId,
): TeamId | undefined {
  if (flag.mainPlayerId !== null) return flag.possessionTeamId;
  if (flag.relatedPlayerId !== null) return flag.relatedPlayerTeamId ?? undefined;
  const name = String(flag.eventDetails);
  if (name.startsWith('offensive')) return flag.possessionTeamId;
  if (name.startsWith('defensive')) return opposingTeamOf(flag.possessionTeamId);
  return undefined;
}

/**
 * Accepted and declined outcomes do not link to flags. The accepted flag is the one whose fouling Team the signed
 * enforcement penalizes: negative yards penalize the acceptance Event's Possession Team, positive yards its opponent.
 * When both flags fit, only the caller's identified flag (its index in the ordered Events) resolves the association.
 */
export function associateAcceptedFlag<T extends EventFacts>({
  events,
  accepted,
  opposingTeamOf,
  acceptedFlagIndex,
}: {
  events: readonly T[];
  accepted: T;
  opposingTeamOf: (team: TeamId) => TeamId;
  acceptedFlagIndex?: number;
}): { flag: T; foulingTeamId: TeamId } | 'ambiguous' | undefined {
  const yards = accepted.eventYards ?? 0;
  const penalized = yards < 0 ? accepted.possessionTeamId : opposingTeamOf(accepted.possessionTeamId);
  // Spec Q9: a spot foul's flag carries the foul spot, which identifies it among the flags.
  const located =
    locatesFoul(accepted.eventDetails) && events.some(flag => flag.eventName === 'flag' && flag.eventYards !== null);
  const fits = events
    .map((flag, index) => ({ flag, index }))
    .filter(({ flag }) => flag.eventName === 'flag' && (!located || flag.eventYards !== null))
    .map(({ flag, index }) => ({ flag, index, team: foulingTeam(flag, opposingTeamOf) }))
    .filter(({ team }) => yards === 0 || team === undefined || team === penalized);
  if (acceptedFlagIndex !== undefined) {
    const chosen = fits.find(({ index }) => index === acceptedFlagIndex);
    if (!chosen) throw new RangeError('The identified accepted flag does not fit the enforcement');
    return { flag: chosen.flag, foulingTeamId: chosen.team ?? penalized };
  }
  if (fits.length > 1) return 'ambiguous';
  const [only] = fits;
  return only && { flag: only.flag, foulingTeamId: only.team ?? penalized };
}

interface PlayFacts {
  gameId: string;
  playId: number;
  playType: string;
}

/**
 * ADR-0004: a Penalty Play holding only penalty Events belongs to the action Play just before it when that action
 * leaves a flag unresolved, records cancelled Events, or is followed by a tack-on acceptance. Record validation groups
 * the two Plays as one foul group; the Rulebook produces the same boundary for a standing action.
 */
export function hasAttachedEnforcement<T extends EventFacts>({
  action,
  actionEvents,
  enforcement,
  enforcementEvents,
}: {
  action?: PlayFacts;
  actionEvents: readonly T[];
  enforcement?: PlayFacts;
  enforcementEvents: readonly T[];
}): boolean {
  if (
    !action ||
    !enforcement ||
    action.playType === 'penalty' ||
    enforcement.playType !== 'penalty' ||
    enforcement.gameId !== action.gameId ||
    enforcement.playId !== action.playId + 1 ||
    enforcementEvents.length === 0 ||
    enforcementEvents.some(e => !penaltyEventNames.has(e.eventName))
  )
    return false;
  const flags = actionEvents.filter(e => e.eventName === 'flag').length;
  const outcomes = actionEvents.filter(
    e => e.eventName === 'penaltyAccepted' || e.eventName === 'penaltyDeclined',
  ).length;
  const unresolved = flags > outcomes && !actionEvents.some(e => e.eventName === 'penaltiesOffset');
  return (
    unresolved ||
    actionEvents.some(e => !e.isRecorded) ||
    enforcementEvents.some(e => e.eventName === 'penaltyAccepted' && e.eventDetails === 'tackOn')
  );
}

/** Enforcement values that need the foul spot on the accepted flag (spec Q9). */
export const locatesFoul = (details: unknown): boolean => details === 'spotFoul' || details === 'kickEndOrFoulSpot';

/**
 * NFLRB 9-5-1-Item 4: a receiving-team foul during a Punt is enforced as if the receivers had the ball. It applies only
 * when the flag falls between the kick and the receivers' possession, and the receivers keep the ball for the rest of
 * the down. Returns the Punt Event.
 */
export function checkKickEndOrFoulSpot<T extends EventFacts>({
  events,
  flag,
  accepted,
  foulingTeamId,
  kickingTeamId,
}: {
  events: readonly T[];
  flag: T;
  accepted: T;
  foulingTeamId: TeamId;
  kickingTeamId: TeamId;
}): T {
  const fail = (reason: string): never => {
    throw new RangeError(`kickEndOrFoulSpot ${reason} (NFLRB 9-5-1-Item 4)`);
  };
  const kick = events.find(event => event.eventName === 'punt');
  if (!kick || kick.eventYards === null) return fail('applies only to a Punt');
  const receivers = accepted.possessionTeamId;
  if (receivers === kickingTeamId || foulingTeamId !== receivers)
    fail('requires a foul by the receiving Team, accepted with the receivers holding the ball');
  const changes = events.filter(event => event.eventName === 'possessionChange' && event.isRecorded);
  const taken = changes[0];
  if (!taken || changes.length !== 1) fail('requires the receivers to keep the ball for the rest of the down');
  const position = (event: T | undefined) => (event ? events.indexOf(event) : -1);
  if (!(position(kick) < position(flag) && position(flag) < position(taken))) fail('requires the foul during the kick');
  if (flag.eventYards === null || accepted.eventYards === null)
    fail('requires the foul spot on its flag Event Yards (spec Q9)');
  return kick;
}

/**
 * NFLRB 9-5-1-Item 4: enforcement from whichever of the end of the kick and the foul spot is worse for the receivers.
 * A foul in their end zone counts at their 20. Returns the receivers' Yards To Goal after enforcement.
 */
export function kickEndOrFoulSpotYardsToGoal<T extends EventFacts>({
  events,
  flag,
  accepted,
  foulingTeamId,
  actionStart,
}: {
  events: readonly T[];
  flag: T;
  accepted: T;
  foulingTeamId: TeamId;
  actionStart: { possessionTeamId: TeamId; yardsToGoal: number };
}): number {
  const kick = checkKickEndOrFoulSpot({
    events,
    flag,
    accepted,
    foulingTeamId,
    kickingTeamId: actionStart.possessionTeamId,
  });
  const receivers = accepted.possessionTeamId;
  const end = 100 - (actionStart.yardsToGoal - (kick.eventYards ?? 0));
  if (end <= 0 || end >= 100)
    throw new RangeError('kickEndOrFoulSpot requires the kick to end in the field of play (NFLRB 9-5-1-Item 4)');
  const flagStart =
    flag.possessionTeamId === actionStart.possessionTeamId ? actionStart.yardsToGoal : 100 - actionStart.yardsToGoal;
  const foulForFlag = flagStart - (flag.eventYards ?? 0);
  const foulForReceivers = flag.possessionTeamId === receivers ? foulForFlag : 100 - foulForFlag;
  if (foulForReceivers <= 0) throw new RangeError('The foul spot is off the field');
  const foul = foulForReceivers >= 100 ? 80 : foulForReceivers;
  return Math.max(end, foul) - (accepted.eventYards ?? 0);
}

/**
 * Spec Q9: a flag's Event Yards locate a spot foul as the signed distance from the action's starting spot, measured
 * toward the goal of the flag's Possession Team. Only the flag of an accepted spot foul carries a value.
 */
export function checkFlagLocations<T extends EventFacts>({
  flags,
  accepted,
  acceptedFlag,
}: {
  flags: readonly T[];
  accepted: readonly T[];
  acceptedFlag?: T;
}): void {
  const spotFoul = accepted.some(event => locatesFoul(event.eventDetails));
  for (const flag of flags) {
    const located = flag.eventYards !== null;
    if (located && (!spotFoul || (acceptedFlag !== undefined && flag !== acceptedFlag)))
      throw new RangeError('Only the flag of an accepted spot foul records the foul spot (spec Q9)');
  }
  if (spotFoul && !flags.some(flag => flag.eventYards !== null))
    throw new RangeError('An accepted spot foul requires the foul spot on its flag Event Yards (spec Q9)');
}

/**
 * 14-1-1 and spec Q9: the Yards To Goal of the ball after spot-foul enforcement, for the acceptance Event's Possession
 * Team. The foul spot is the action's starting spot moved by the flag's Event Yards in the flag Team's direction; the
 * accepted yards then move the ball from there, positive toward the acceptance Team's goal.
 */
export function spotFoulYardsToGoal({
  flag,
  accepted,
  actionStart,
}: {
  flag: EventFacts;
  accepted: EventFacts;
  actionStart: { possessionTeamId: TeamId; yardsToGoal: number };
}): number {
  if (flag.eventYards === null || accepted.eventYards === null)
    throw new RangeError('An accepted spot foul requires the foul spot on its flag Event Yards (spec Q9)');
  const flip = (team: TeamId, other: TeamId, yardsToGoal: number) => (team === other ? yardsToGoal : 100 - yardsToGoal);
  const foulForFlagTeam =
    flip(actionStart.possessionTeamId, flag.possessionTeamId, actionStart.yardsToGoal) - flag.eventYards;
  if (foulForFlagTeam < 0 || foulForFlagTeam > 100) throw new RangeError('The foul spot is off the field');
  return flip(flag.possessionTeamId, accepted.possessionTeamId, foulForFlagTeam) - accepted.eventYards;
}

/**
 * NFLRB 14-1-2-Item 5: a Team B foul gives Team A first-and-10, except these, which keep the Down unless the distance
 * reaches the line to gain. Illegal formation by the defense is an exception only during a scrimmage kick (Item 5(10)).
 */
const DOWN_KEEPING_FOULS: ReadonlySet<string> = new Set<FoulName>([
  'offsides',
  'neutralZoneInfraction',
  'delayOfGame',
  'defensiveDelayOfGame',
  'illegalSubstitution',
  'tooManyMenOnField',
  'defensiveTooManyMenOnField',
]);

export function keepsDownForDefense(foulName: string, { scrimmageKick }: { scrimmageKick: boolean }): boolean {
  return DOWN_KEEPING_FOULS.has(foulName) || (scrimmageKick && foulName === 'illegalFormation');
}

/**
 * At most two flags across an action and its enforcement, with one of the supported dispositions: one acceptance, one
 * decline, two declines, a decline then an acceptance, or offsetting, which always follows its two flags.
 */
export function checkPenaltyOutcomes(flagCount: number, outcomeNames: readonly string[]): void {
  if (flagCount > 2) throw new RangeError('At most two flags are allowed across action and enforcement');
  const sequence = outcomeNames.join(',');
  const valid =
    flagCount === 0
      ? sequence === ''
      : flagCount === 1
        ? sequence === 'penaltyAccepted' || sequence === 'penaltyDeclined'
        : ['penaltyDeclined,penaltyDeclined', 'penaltyDeclined,penaltyAccepted', 'penaltiesOffset'].includes(sequence);
  if (!valid) throw new RangeError('Invalid penalty outcome combination or order');
}
