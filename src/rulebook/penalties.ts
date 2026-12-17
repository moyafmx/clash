import {
  associateAcceptedFlag,
  checkFlagLocations,
  checkPenaltyOutcomes,
  interpretAction,
  interpretConversion,
  keepsDownForDefense,
  kickEndOrFoulSpotYardsToGoal,
  locatesFoul,
  penaltyEventNames,
  spotFoulYardsToGoal,
} from '../event-interpretation.ts';
import {
  type Event,
  FINAL_STATE_PLAY_ID,
  type Play,
  type PlayerId,
  parseEvent,
  parsePlay,
  type TeamId,
} from '../football-entities.ts';
import { adjudicateAction } from './action.ts';
import { conversionCanChangeWinner, overtimeReadyToDecide, possessionScoreMargin } from './overtime.ts';
import {
  conversionDrivePlay,
  driveContextOf,
  freeKickSetups,
  nextDrivePlay,
  offering,
  opposingTeamOf,
  scrimmagePlayTypes,
  stateValues,
} from './shared.ts';
import type { GameStateValues, RulebookInput, RulebookResult } from './types.ts';

export const isPenaltyEvent = (event: { eventName: string }) => penaltyEventNames.has(event.eventName);

/** Renumber one Play's Events from 1 and mark its first and last. */
function renumber(events: readonly Event[], playId: Play['playId']): Event[] {
  return events.map((event, index) =>
    parseEvent({
      ...event,
      playId,
      eventOrder: index + 1,
      isPlayStart: index === 0,
      isPlayEnd: index === events.length - 1,
    }),
  );
}

/** The Penalty Play's summary: the possession Team's fouler as Main Player, the opposing fouler as Related Player. */
function foulerSummary(flags: readonly Event[], possessionTeamId: TeamId) {
  let mainPlayerId: PlayerId | null = null;
  let related: { relatedPlayerId: PlayerId; relatedPlayerTeamId: TeamId } | null = null;
  for (const flag of flags) {
    const player = flag.mainPlayerId ?? flag.relatedPlayerId;
    const team = flag.mainPlayerId !== null ? flag.possessionTeamId : flag.relatedPlayerTeamId;
    if (player === null || team === null) continue;
    if (team === possessionTeamId) mainPlayerId = player;
    else related = { relatedPlayerId: player, relatedPlayerTeamId: team };
  }
  return { mainPlayerId, ...(related ?? { relatedPlayerId: null, relatedPlayerTeamId: null }) };
}

/**
 * The Down after an accepted distance penalty (NFLRB 14-1-2). After a change of possession during the down, the Team
 * holding the ball has first-and-10 (Item 6). A Team B foul gives first-and-10 except the Item 5 exceptions; otherwise
 * the Down stays unless the distance reaches the line to gain (Items 1, 4, 5, 7). The line to gain stays where it was
 * (Item 3). No supported Foul Name carries loss of Down (Item 2).
 */
function downAfterEnforcement(
  state: GameStateValues,
  context: { yards: number; possessionChanged: boolean; foulByOffense: boolean; keepsDown: boolean },
): Pick<GameStateValues, 'down' | 'yardsToDown' | 'yardsToGoal'> {
  const yardsToGoal = state.yardsToGoal - context.yards;
  if (!Number.isInteger(yardsToGoal) || yardsToGoal < 1 || yardsToGoal >= 100)
    throw new RangeError('Enforcement crosses a goal line; record the half-distance yards actually enforced (14-2-1)');
  const firstAndTen = { down: 1 as const, yardsToDown: Math.min(10, yardsToGoal), yardsToGoal };
  if (state.down === null || state.yardsToDown === null) throw new RangeError('Enforcement requires a scrimmage Down');
  if (context.possessionChanged || (!context.foulByOffense && !context.keepsDown)) return firstAndTen;
  const yardsToDown = state.yardsToDown - context.yards;
  return yardsToDown <= 0 ? firstAndTen : { down: state.down, yardsToDown, yardsToGoal };
}

/**
 * Applies recorded penalty dispositions (NFLRB 14). A foul that replays the Down, including a foul before the snap, an
 * accepted foul that cancels the action, or offsetting fouls (14-1-2-Item 8), is one Penalty Play holding the whole
 * history. A declined foul leaves the action's own records. Tack-on enforcement after an action that stands is a
 * separate Penalty Play with zero Duration (ADR-0004). Every enforcement stops the Clock (4-3-2(e)).
 */
export function adjudicatePenalties(input: RulebookInput): RulebookResult {
  const penaltyFacts = readPenalties(input);
  const { action, offset, returnCancelled } = penaltyFacts;
  // The Down is replayed before the snap, after offsetting fouls, or when the action is cancelled (14-1-2, 14-4).
  return !action.length || offset || (action.some(event => !event.isRecorded) && !returnCancelled)
    ? replayDown(penaltyFacts)
    : standThenEnforce(penaltyFacts);
}

/** Checks the penalty Events and the accepted flag, and returns the facts both enforcement paths use. */
function readPenalties(input: RulebookInput) {
  const { initialState, lastUsedPlayId, startingPlayType } = input;
  const { leagueId, seasonId, gameId, possessionTeamId } = initialState;
  const playId = (lastUsedPlayId + 1) as Play['playId'];
  const events = input.events.map(event => parseEvent({ ...event, leagueId, seasonId, gameId, playId }));
  if (
    new Set(events.map(event => event.eventId)).size !== events.length ||
    events.some(
      (event, index) =>
        event.eventOrder !== index + 1 ||
        event.isPlayStart !== (index === 0) ||
        event.isPlayEnd !== (index === events.length - 1),
    )
  )
    throw new RangeError('Invalid Event identity, order, or boundary');

  const action = events.filter(event => !isPenaltyEvent(event));
  const flags = events.filter(event => event.eventName === 'flag');
  const outcomes = events.filter(event => isPenaltyEvent(event) && event.eventName !== 'flag');
  checkPenaltyOutcomes(
    flags.length,
    outcomes.map(event => event.eventName),
  );
  if (outcomes.at(-1) !== events.at(-1)) throw new RangeError('The final penalty outcome must end the action');
  const accepted = outcomes.find(event => event.eventName === 'penaltyAccepted');
  const offset = outcomes.some(event => event.eventName === 'penaltiesOffset');
  const scrimmageKick = startingPlayType === 'punt' || startingPlayType === 'fieldGoal';
  const association = accepted
    ? associateAcceptedFlag({
        events,
        accepted,
        opposingTeamOf: team => opposingTeamOf(initialState, team),
        ...(input.acceptedFlagIndex === undefined ? {} : { acceptedFlagIndex: input.acceptedFlagIndex }),
      })
    : undefined;
  if (association === 'ambiguous')
    throw new RangeError('Both flags fit the enforcement; identify the accepted flag by its Event position');
  if (accepted && !association) throw new RangeError('Enforcement yard direction disagrees with fouling Team');
  checkFlagLocations({
    flags,
    accepted: accepted ? [accepted] : [],
    ...(association ? { acceptedFlag: association.flag } : {}),
  });
  // 14-1-1 and spec Q9: a spot foul moves the ball from the foul spot its flag records.
  const actionStart = { possessionTeamId, yardsToGoal: initialState.yardsToGoal };
  const enforcedYards = (from: { possessionTeamId: TeamId; yardsToGoal: number }) => {
    if (!accepted || !association) return accepted?.eventYards ?? 0;
    if (accepted.eventDetails === 'spotFoul')
      return from.yardsToGoal - spotFoulYardsToGoal({ flag: association.flag, accepted, actionStart });
    if (accepted.eventDetails === 'kickEndOrFoulSpot')
      return (
        from.yardsToGoal -
        kickEndOrFoulSpotYardsToGoal({
          events,
          flag: association.flag,
          accepted,
          foulingTeamId: association.foulingTeamId,
          actionStart,
        })
      );
    return accepted.eventYards ?? 0;
  };
  const keepsDown = association ? keepsDownForDefense(String(association.flag.eventDetails), { scrimmageKick }) : false;

  // A spot foul during a return that stands: the return after the foul is cancelled and the ball goes back from the
  // foul spot (14-1-1). Only return movement after the foul may be cancelled.
  const cancelledIds = new Set(action.filter(event => !event.isRecorded).map(event => event.eventId));
  const firstCancelled = action.find(event => !event.isRecorded);
  const returnCancelled =
    locatesFoul(accepted?.eventDetails) &&
    association !== undefined &&
    firstCancelled !== undefined &&
    action[0]?.isRecorded === true &&
    action.slice(action.indexOf(firstCancelled)).every(event => !event.isRecorded) &&
    firstCancelled.eventOrder > association.flag.eventOrder;
  if (returnCancelled) {
    const cancelled = action.filter(event => !event.isRecorded);
    if (
      !cancelled[0]?.eventName.endsWith('Return') ||
      cancelled.some(
        event =>
          !event.eventName.endsWith('Return') &&
          !['tackleInbounds', 'tackleAssist', 'playerOutbounds'].includes(event.eventName),
      )
    )
      throw new RangeError('A spot foul may cancel only the return movement after the foul');
  }
  return {
    input,
    startingPlayType,
    possessionTeamId,
    playId,
    events,
    action,
    flags,
    accepted,
    offset,
    association,
    enforcedYards,
    keepsDown,
    cancelledIds,
    returnCancelled,
  };
}

/** One Penalty Play holding the whole history; the Down, extra point, two-point conversion or free kick is replayed. */
function replayDown({
  input,
  startingPlayType,
  possessionTeamId,
  playId,
  events,
  action,
  flags,
  accepted,
  offset,
  association,
  enforcedYards,
  keepsDown,
}: ReturnType<typeof readPenalties>): RulebookResult {
  const { initialState, elapsedClockSeconds } = input;
  const conversion = startingPlayType === 'extraPoint' || startingPlayType === 'twoPointConversion';
  if (!accepted && !offset) throw new RangeError('Cancelled action Events require an accepted or offsetting foul');
  if (action.some(event => event.isRecorded))
    throw new RangeError('A foul that replays the Down cancels every action Event');
  if (accepted?.eventDetails === 'tackOn')
    throw new RangeError('A replayed Down is enforced from the previous spot or the spot of the foul');
  if (accepted?.eventDetails === 'kickEndOrFoulSpot')
    throw new RangeError('kickEndOrFoulSpot requires the Punt to stand (NFLRB 9-5-1-Item 4)');
  const freeKick = startingPlayType === 'kickoff' || startingPlayType === 'onsideKick';
  if (accepted?.eventDetails === 'spotFoul' && freeKick)
    throw new RangeError('A replayed free kick is enforced from the previous spot (NFLRB 14-5-2-Item 1)');
  if (!action.length && elapsedClockSeconds !== 0)
    throw new RangeError('A foul before the snap takes no Game Clock time');
  if (conversion && elapsedClockSeconds !== 0)
    throw new RangeError('An extra point or two-point conversion is untimed (NFLRB 4-3-2(h))');
  if (action.length && (startingPlayType === 'extraPoint' || startingPlayType === 'twoPointConversion'))
    interpretConversion({
      events: action,
      conversionType: startingPlayType,
      possessionTeamId,
      opposingTeamId: opposingTeamOf(initialState, possessionTeamId),
    });
  else if (action.length) {
    const entry = startingPlayType === 'rush' || startingPlayType === 'pass' ? 'snap' : startingPlayType;
    if (entry === 'extraPoint' || entry === 'twoPointConversion')
      throw new RangeError(`Unsupported Rulebook starting Play Type: ${startingPlayType}`);
    interpretAction({
      events: action,
      entry,
      possessionTeamId,
      opposingTeamId: opposingTeamOf(initialState, possessionTeamId),
    });
  }
  if (accepted && accepted.possessionTeamId !== possessionTeamId)
    throw new RangeError('penaltyAccepted has incorrect pre-Event possession');
  const startClockSeconds = initialState.clockSecondsRemaining;
  if (
    !Number.isInteger(elapsedClockSeconds) ||
    elapsedClockSeconds < 0 ||
    elapsedClockSeconds > startClockSeconds ||
    (startClockSeconds === 0 && !conversion)
  )
    throw new RangeError('Invalid Clock or Duration for a penalty');
  const endClockSeconds = startClockSeconds - elapsedClockSeconds;
  const foulByOffense = association ? association.foulingTeamId === possessionTeamId : false;
  const clockAfter: 'expired' | 'stopped' = endClockSeconds === 0 ? 'expired' : 'stopped';
  const yards = enforcedYards({ possessionTeamId, yardsToGoal: initialState.yardsToGoal });
  const play = parsePlay({
    ...initialState,
    playId,
    ...(freeKick
      ? { driveNumber: null, playOrder: null }
      : conversion
        ? conversionDrivePlay(driveContextOf(input), possessionTeamId)
        : nextDrivePlay(driveContextOf(input), possessionTeamId)),
    possessionTeamId,
    playType: 'penalty',
    ...foulerSummary(offset ? flags : association ? [association.flag] : [], possessionTeamId),
    yardGain: yards,
    playDurationSeconds: elapsedClockSeconds,
    clockRunStopAfterPlay: clockAfter,
  });
  const endState = {
    ...stateValues(initialState),
    clockSecondsRemaining: endClockSeconds,
    clockRunStopStatus: clockAfter,
  };
  if (conversion && endClockSeconds === 0) {
    if (initialState.down !== null || initialState.clockRunStopStatus !== 'expired')
      throw new RangeError('A cancelled attempt at 0:00 requires an expired conversion state');
    return {
      plays: [play],
      events: renumber(events, playId),
      resultingState: endState,
      ...offering(freeKickSetups(endState, possessionTeamId)),
    };
  }
  if (conversion) {
    // 11-3-3: the attempt is replayed. Team A may enforce from the spot it attempted from or from the other
    // option's spot; each setup applies the recorded yards to its own spot.
    const nextPlaySetups = conversionSetups(
      endState,
      possessionTeamId,
      startingPlayType,
      initialState.yardsToGoal,
      yards,
    );
    return {
      plays: [play],
      events: renumber(events, playId),
      resultingState: nextPlaySetups.get(startingPlayType) ?? [...nextPlaySetups.values()][0] ?? endState,
      ...offering(nextPlaySetups),
    };
  }
  if (freeKick) {
    // 6-1-3: the free kick is replayed from the enforced kick spot, kept in each kick's own view.
    // Yards favor the free kick's Possession Team: the receivers on a Kickoff, the kickers on an Onside Kick.
    const receiverYardsToGoal =
      startingPlayType === 'onsideKick' ? 100 - (initialState.yardsToGoal - yards) : initialState.yardsToGoal - yards;
    if (receiverYardsToGoal < 1 || receiverYardsToGoal >= 100) throw new RangeError('Enforcement crosses a goal line');
    const kicker =
      startingPlayType === 'onsideKick' ? possessionTeamId : opposingTeamOf(initialState, possessionTeamId);
    const nextPlaySetups = freeKickSetups({ ...endState, clockRunStopStatus: 'stopped' }, kicker, receiverYardsToGoal);
    return {
      plays: [play],
      events: renumber(events, playId),
      resultingState: nextPlaySetups.get(startingPlayType === 'onsideKick' ? 'onsideKick' : 'kickoff') ?? endState,
      ...offering(nextPlaySetups),
    };
  }
  const down = offset
    ? {}
    : downAfterEnforcement(initialState, { yards, possessionChanged: false, foulByOffense, keepsDown });
  return {
    plays: [play],
    events: renumber(events, playId),
    resultingState: { ...endState, ...down },
    allowedPlayTypes: scrimmagePlayTypes(),
  };
}

/** The action stands. A declined foul stays in its Play; a tack-on acceptance becomes its own Penalty Play. */
function standThenEnforce({
  input,
  startingPlayType,
  possessionTeamId,
  playId,
  events,
  action,
  accepted,
  association,
  enforcedYards,
  keepsDown,
  cancelledIds,
}: ReturnType<typeof readPenalties>): RulebookResult {
  const { initialState } = input;
  const lastAction = action.at(-1);
  const penaltyPlayEvents = accepted
    ? events.filter(
        event =>
          event === accepted || (event.eventName === 'flag' && lastAction && event.eventOrder > lastAction.eventOrder),
      )
    : [];
  if (accepted?.eventDetails === 'scrimmage')
    throw new RangeError('Previous-spot enforcement cancels the action; record its Events as cancelled');
  const actionEvents = renumber(
    action.map(event => parseEvent({ ...event, isRecorded: true })),
    playId,
  );
  const unpenalizedResult = adjudicateAction({ ...input, events: actionEvents } as RulebookInput);
  // At expiry a standing action keeps its original result, including any required conversion at its usual spots.
  const margin = possessionScoreMargin(unpenalizedResult.resultingState);
  const decidingTurnover =
    accepted !== undefined &&
    input.initialState.period === 'OT' &&
    !cancelledIds.size &&
    input.initialState.homeScore !== input.initialState.awayScore &&
    margin !== 0 &&
    (!unpenalizedResult.allowedPlayTypes.has('extraPoint') || !conversionCanChangeWinner(margin)) &&
    unpenalizedResult.events.some(event => event.eventName === 'possessionChange') &&
    overtimeReadyToDecide(input, unpenalizedResult);
  const dropsEnforcement =
    accepted !== undefined && (unpenalizedResult.resultingState.clockSecondsRemaining === 0 || decidingTurnover);
  const actionPlayEvents = dropsEnforcement
    ? events.filter(event => event !== accepted && event !== association?.flag)
    : events.filter(event => !penaltyPlayEvents.includes(event));
  const standingResult = dropsEnforcement ? unpenalizedResult : cancelReturn(unpenalizedResult, cancelledIds, input);
  const eventsByPlay = standingResult.plays.map(play =>
    standingResult.events.filter(event => event.playId === play.playId),
  );
  // Each kept flag or decline follows the action Event it was recorded after.
  for (const penalty of actionPlayEvents.filter(isPenaltyEvent)) {
    const preceding = [...actionPlayEvents.slice(0, actionPlayEvents.indexOf(penalty))]
      .reverse()
      .find(event => !isPenaltyEvent(event));
    const playIndex = preceding
      ? eventsByPlay.findIndex(playEvents => playEvents.some(event => event.eventId === preceding.eventId))
      : 0;
    const playEvents = eventsByPlay[playIndex] ?? [];
    // Keep later penalty Events after earlier ones that follow the same action Event.
    let insertAt = preceding ? playEvents.findIndex(event => event.eventId === preceding.eventId) + 1 : 0;
    while (playEvents[insertAt] && isPenaltyEvent(playEvents[insertAt] as Event)) insertAt++;
    eventsByPlay[playIndex] = [...playEvents.slice(0, insertAt), penalty, ...playEvents.slice(insertAt)];
  }
  const renumbered = eventsByPlay.map((playEvents, index) =>
    renumber(playEvents, standingResult.plays[index]?.playId ?? playId),
  );
  for (const playEvents of renumbered) {
    const finalPenaltyOutcome = [...playEvents]
      .reverse()
      .find(event => isPenaltyEvent(event) && event.eventName !== 'flag');
    if (finalPenaltyOutcome && finalPenaltyOutcome !== playEvents.at(-1))
      throw new RangeError('The final penalty outcome must end its Play');
  }
  const result = { ...standingResult, events: renumbered.flat() };
  if (!accepted || !association) return result;

  const lastPlay = standingResult.plays.at(-1);
  const state = standingResult.resultingState;
  if (!lastPlay) throw new RangeError('Enforcement requires an action Play');
  if (standingResult.allowedPlayTypes.has('extraPoint') || state.down === null)
    return enforceAfterScore({
      standingResult,
      result,
      penaltyPlayEvents,
      accepted,
      association,
      lastPlay,
      dropsEnforcement,
    });
  const endPossessionTeamId = renumbered
    .at(-1)
    ?.reduce(
      (team, event) =>
        event.eventName === 'possessionChange' && event.isRecorded ? opposingTeamOf(initialState, team) : team,
      lastPlay.possessionTeamId,
    );
  if (endPossessionTeamId !== state.possessionTeamId || accepted.possessionTeamId !== endPossessionTeamId)
    throw new RangeError('Tack-on enforcement requires the Team holding the ball at the end of the action');
  if (dropsEnforcement) return result;
  const possessionChanged = startingPlayType === 'kickoff' || endPossessionTeamId !== possessionTeamId;
  const foulByOffense = association.foulingTeamId === endPossessionTeamId;
  const yards = enforcedYards(state);
  // A flag before the action's last Event is a foul during the down; a later one is a dead-ball foul after it.
  const duringDown = lastAction !== undefined && association.flag.eventOrder < lastAction.eventOrder;
  const down =
    duringDown && !possessionChanged && (foulByOffense || keepsDown) && initialState.yardsToDown !== null
      ? // 14-1-2-Items 1 and 5: the Down of the play just run is repeated unless the ball reaches the original line to gain.
        downAfterEnforcement(
          {
            ...state,
            down: initialState.down,
            yardsToDown: state.yardsToGoal - (initialState.yardsToGoal - initialState.yardsToDown),
          },
          { yards, possessionChanged, foulByOffense, keepsDown },
        )
      : // 14-4-9: after a dead-ball foul the Down counts (14-1-2-Item 4 for Team A, Items 5 and 6 otherwise).
        downAfterEnforcement(state, { yards, possessionChanged, foulByOffense, keepsDown });
  const firstActionPlay = standingResult.plays[0];
  const clockAfter = 'stopped';
  const enforcementId = (lastPlay.playId + 1) as Play['playId'];
  if (enforcementId >= FINAL_STATE_PLAY_ID) throw new RangeError('Invalid last used Play ID');
  const enforcement = parsePlay({
    ...initialState,
    playId: enforcementId,
    // A tack-on without a change of possession stays in the Drive; post-turnover enforcement has none (ADR-0004).
    ...(!possessionChanged &&
    standingResult.plays.length === 1 &&
    firstActionPlay?.driveNumber !== null &&
    firstActionPlay?.playOrder != null
      ? { driveNumber: firstActionPlay.driveNumber, playOrder: firstActionPlay.playOrder + 1 }
      : { driveNumber: null, playOrder: null }),
    possessionTeamId: endPossessionTeamId,
    playType: 'penalty',
    ...foulerSummary([association.flag], endPossessionTeamId),
    yardGain: yards,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: clockAfter,
  });
  return {
    enforcementInitialState: { ...state, clockRunStopStatus: clockAfter },
    plays: [...standingResult.plays, enforcement],
    events: [...result.events, ...renumber(penaltyPlayEvents, enforcementId)],
    resultingState: { ...state, ...down, clockRunStopStatus: clockAfter },
    allowedPlayTypes: scrimmagePlayTypes(),
    // The action's first down stands unless enforcement takes the new series away (14-1-2-Items 1 and 5).
    ...(standingResult.firstDown && down.down === 1 && { firstDown: true }),
  };
}

/**
 * Setups for an extra point or two-point conversion after enforcement (11-3-3): the attempted option from the spot it
 * was attempted from, any other from its own spot (11-3-1: the 15 for a kick, the 2 for a run or pass). An option whose
 * enforced spot would cross a goal line is not offered.
 */
function conversionSetups(
  state: GameStateValues,
  team: TeamId,
  attempted: 'extraPoint' | 'twoPointConversion' | null,
  attemptedYardsToGoal: number,
  yards: number,
): ReadonlyMap<Play['playType'], GameStateValues> {
  const setups = new Map<Play['playType'], GameStateValues>();
  for (const [type, standard] of [
    ['extraPoint', 15],
    ['twoPointConversion', 2],
  ] as const) {
    // The recorded yards were enforced for the attempted option. Applied to another spot, a gain is limited to half
    // the distance to the goal (14-2-1).
    const yardsToGoal =
      type === attempted ? attemptedYardsToGoal - yards : standard - Math.min(yards, Math.floor(standard / 2));
    if (yardsToGoal >= 1 && yardsToGoal < 100)
      setups.set(type, { ...state, possessionTeamId: team, down: null, yardsToDown: null, yardsToGoal });
  }
  if (!setups.size) throw new RangeError('Enforcement crosses a goal line');
  return setups;
}

/**
 * NFLRB 14-2-3 and 11-3-3: a foul during a down that scores, with the score standing, is enforced on the next Play: a
 * touchdown's extra point or two-point conversion, or the free kick after any other score. It is a separate untimed
 * Penalty Play, recorded `tackOn`, whose Possession Team is the Team that next has the ball.
 */
function enforceAfterScore({
  standingResult,
  result,
  penaltyPlayEvents,
  accepted,
  association,
  lastPlay,
  dropsEnforcement,
}: {
  standingResult: RulebookResult;
  result: RulebookResult;
  penaltyPlayEvents: readonly Event[];
  accepted: Event;
  association: { flag: Event; foulingTeamId: TeamId };
  lastPlay: Play;
  dropsEnforcement: boolean;
}): RulebookResult {
  if (accepted.eventDetails !== 'tackOn')
    throw new RangeError('Enforcement after a score is recorded as tackOn on the next Play (NFLRB 14-2-3)');
  const state = standingResult.resultingState;
  const touchdown =
    standingResult.allowedPlayTypes.has('extraPoint') || standingResult.allowedPlayTypes.has('twoPointConversion');
  const setups = standingResult.nextPlaySetups;
  const kickoff = setups?.get('kickoff');
  const nextTeam = touchdown ? state.possessionTeamId : kickoff?.possessionTeamId;
  if (!nextTeam || (!touchdown && !kickoff)) throw new RangeError('A score must offer its next Play');
  if (accepted.possessionTeamId !== nextTeam)
    throw new RangeError('penaltyAccepted after a score belongs to the Team that next has the ball');
  if (dropsEnforcement) return result;
  const yards = accepted.eventYards ?? 0;
  const nextSetup = touchdown ? (setups?.get('extraPoint') ?? setups?.get('twoPointConversion')) : kickoff;
  if (!nextSetup) throw new RangeError('A score must offer its next Play');
  const nextPlaySetups = touchdown
    ? conversionSetups(nextSetup, nextTeam, null, 15, yards)
    : freeKickSetups(nextSetup, opposingTeamOf(state, nextTeam), nextSetup.yardsToGoal - yards);
  if (
    !touchdown &&
    ((nextPlaySetups.get('kickoff')?.yardsToGoal ?? 0) < 1 ||
      (nextPlaySetups.get('kickoff')?.yardsToGoal ?? 100) >= 100)
  )
    throw new RangeError('Enforcement crosses a goal line');
  const enforcementId = (lastPlay.playId + 1) as Play['playId'];
  if (enforcementId >= FINAL_STATE_PLAY_ID) throw new RangeError('Invalid last used Play ID');
  // The scoring Team keeps a touchdown's Drive for the extra point or two-point conversion; enforcement before a free
  // kick belongs to no Drive (ADR-0003, ADR-0004).
  const drive =
    touchdown && lastPlay.possessionTeamId === nextTeam && lastPlay.driveNumber !== null && lastPlay.playOrder !== null
      ? { driveNumber: lastPlay.driveNumber, playOrder: lastPlay.playOrder + 1 }
      : { driveNumber: null, playOrder: null };
  const enforcement = parsePlay({
    ...lastPlay,
    playId: enforcementId,
    ...drive,
    possessionTeamId: nextTeam,
    playType: 'penalty',
    ...foulerSummary([association.flag], nextTeam),
    yardGain: yards,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: 'stopped',
  });
  return {
    enforcementInitialState: { ...nextSetup, clockRunStopStatus: 'stopped' },
    plays: [...standingResult.plays, enforcement],
    events: [...result.events, ...renumber(penaltyPlayEvents, enforcementId)],
    resultingState: state,
    ...offering(nextPlaySetups),
    // Enforcement after a touchdown does not take back its first down.
    ...(standingResult.firstDown && { firstDown: true }),
  };
}

/**
 * Marks the return Events after a spot foul as cancelled in an action adjudicated as fully run. The ball stays where
 * the recorded Events left it, and the Play's net Yard Gain counts only recorded movement.
 */
function cancelReturn(result: RulebookResult, cancelledIds: ReadonlySet<number>, input: RulebookInput): RulebookResult {
  if (!cancelledIds.size) return result;
  const [play] = result.plays;
  if (!play || result.plays.length !== 1) throw new RangeError('A cancelled return must stay in one action Play');
  const events = result.events.map(event =>
    cancelledIds.has(event.eventId) ? parseEvent({ ...event, isRecorded: false }) : event,
  );
  const cancelledReturnYards = events
    .filter(event => !event.isRecorded && event.eventName.endsWith('Return'))
    .reduce((total, event) => total + (event.eventYards ?? 0), 0);
  const yardsToGoal = result.resultingState.yardsToGoal + cancelledReturnYards;
  if (yardsToGoal < 1 || yardsToGoal >= 100) throw new RangeError('The cancelled return leaves the ball off the field');
  const { initialState, startingPlayType } = input;
  const opposingTeamId = opposingTeamOf(initialState, initialState.possessionTeamId);
  const netYardGain =
    play.yardGain === null
      ? null
      : (interpretAction({
          events,
          entry: startingPlayType === 'punt' || startingPlayType === 'fieldGoal' ? startingPlayType : 'snap',
          possessionTeamId: initialState.possessionTeamId,
          opposingTeamId,
          initialYardsToGoal: initialState.yardsToGoal,
        }).groups[0]?.yardGain ?? null);
  return {
    ...result,
    plays: [parsePlay({ ...play, yardGain: netYardGain })],
    events,
    resultingState: { ...result.resultingState, yardsToGoal, yardsToDown: Math.min(10, yardsToGoal) },
  };
}
