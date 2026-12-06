// The shared Event grammar for the Rulebook and record validation. Internals live in ./event-interpretation/:
// shape (Event slot checks), clock (Clock Play Events), scrimmage-readers (snap openings, tackle endings,
// completions and sacks), conversions (Extra Point and Two Point Conversion), action (scrimmage, kick and
// continuation actions) and penalties (flags, accepted outcomes and foul spots).
export {
  type ActionEnding,
  type ActionEntry,
  type ActionGroup,
  type ActionInterpretation,
  interpretAction,
  type KickFacts,
} from './event-interpretation/action.ts';
export {
  type ClockEventName,
  checkClockEvents,
  clockEventNames,
  isClockEventName,
} from './event-interpretation/clock.ts';
export { interpretConversion } from './event-interpretation/conversions.ts';
export {
  associateAcceptedFlag,
  checkFlagLocations,
  checkKickEndOrFoulSpot,
  checkPenaltyOutcomes,
  foulingTeam,
  hasAttachedEnforcement,
  keepsDownForDefense,
  kickEndOrFoulSpotYardsToGoal,
  locatesFoul,
  penaltyEventNames,
  spotFoulYardsToGoal,
} from './event-interpretation/penalties.ts';
