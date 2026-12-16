import {
  type ActionEntry,
  associateAcceptedFlag,
  checkClockEvents,
  checkFlagLocations,
  checkKickEndOrFoulSpot,
  checkPenaltyOutcomes,
  foulingTeam,
  hasAttachedEnforcement,
  interpretAction,
  interpretConversion,
  isClockEventName,
  kickEndOrFoulSpotYardsToGoal,
  penaltyEventNames,
  spotFoulYardsToGoal,
} from './event-interpretation.ts';
import type { ActionDetails, Event, Game, Play, Player, PlayerId, TeamId } from './football-entities.ts';
import { opposingTeamOf } from './rulebook/shared.ts';

export function checkActionDetails({
  action,
  game,
  players,
}: {
  action: ActionDetails;
  game: Game;
  players: readonly Player[];
}): void {
  if (action.possessionTeamId !== game.homeTeamId && action.possessionTeamId !== game.awayTeamId)
    throw new RangeError('Possession Team must participate in Game');
  if (
    action.relatedPlayerTeamId !== null &&
    action.relatedPlayerTeamId !== game.homeTeamId &&
    action.relatedPlayerTeamId !== game.awayTeamId
  )
    throw new RangeError('Related Player Team must participate in Game');
  for (const [id, team] of [
    [action.mainPlayerId, action.possessionTeamId],
    [action.relatedPlayerId, action.relatedPlayerTeamId],
  ]) {
    if (
      id !== null &&
      !players.some(player => player.seasonId === game.seasonId && player.playerId === id && player.teamId === team)
    )
      throw new RangeError('Player reference or current Team membership is invalid');
  }
}

/** Facts adjudicated outside the record validator, not additional persisted Event fields. */
export interface PlaySituation {
  gameId: Play['gameId'];
  playId: Play['playId'];
  initialYardsToGoal: number;
  endingYardsToGoal?: number;
  fieldGoalDistance?: number;
}

export interface PlayOutcome {
  gameId: Play['gameId'];
  playId: Play['playId'];
  possessionTeamIdAfterEvents: TeamId;
  touchdownTeamId: TeamId | null;
}

/** Validate one action and its optional following enforcement as one supported foul group. */
export function checkPenaltyGroups({
  plays,
  events,
  games,
}: {
  plays: readonly Play[];
  events: readonly Event[];
  games: readonly Game[];
}): void {
  const ordered = [...plays].sort((a, b) => a.gameId.localeCompare(b.gameId) || a.playId - b.playId);
  const consumed = new Set<Play>();
  for (const [index, play] of ordered.entries()) {
    if (consumed.has(play)) continue;
    const eventsOf = (item: Play) =>
      events
        .filter(e => e.gameId === item.gameId && e.playId === item.playId)
        .sort((a, b) => a.eventOrder - b.eventOrder);
    let action = play;
    let actionEvents = eventsOf(play);
    const own = [...actionEvents];
    let cursor = index + 1;
    let next = ordered[cursor];
    let nextEvents = next?.gameId === play.gameId ? eventsOf(next) : [];
    // A flag on a return can be resolved after a lost fumble on a continuation Play.
    while (
      next &&
      isContinuationFumble({ play: next, events: nextEvents, previousPlay: action, previousEvents: actionEvents })
    ) {
      consumed.add(next);
      action = next;
      actionEvents = nextEvents;
      own.push(...actionEvents);
      next = ordered[++cursor];
      nextEvents = next?.gameId === play.gameId ? eventsOf(next) : [];
    }
    const attached = hasAttachedEnforcement({
      action,
      actionEvents: own,
      enforcement: next,
      enforcementEvents: nextEvents,
    });
    const following = attached ? nextEvents : [];
    if (attached) consumed.add(next);
    const group = [...own, ...following];
    const flags = group.filter(e => e.eventName === 'flag');
    const outcomes = group.filter(e => penaltyEventNames.has(e.eventName) && e.eventName !== 'flag');
    checkPenaltyOutcomes(
      flags.length,
      outcomes.map(e => e.eventName),
    );
    const accepts = group.filter(e => e.eventName === 'penaltyAccepted');
    for (const accepted of accepts) {
      if (accepted.eventDetails === 'tackOn' && group.some(e => !e.isRecorded))
        throw new RangeError('Tack-on enforcement preserves action Events');
      const game = games.find(candidate => candidate.gameId === play.gameId);
      const other = (team: TeamId) => (game ? opposingTeamOf(game, team) : team);
      if (flags.length && !associateAcceptedFlag({ events: flags, accepted, opposingTeamOf: other }))
        throw new RangeError('Enforcement yard direction disagrees with fouling Team');
    }
    checkFlagLocations({ flags, accepted: accepts });
    for (const e of group) {
      if (penaltyEventNames.has(e.eventName) && !e.isRecorded)
        throw new RangeError('Flags and penalty outcomes must be recorded');
      if (!e.isRecorded && !accepts.length && !own.some(item => item.eventName === 'penaltiesOffset'))
        throw new RangeError('Cancelled Event requires accepted or offsetting penalty');
    }
  }
}

/** Historical branches remain intact; only recorded Events contribute effective outcomes. */
export function checkPlayType({
  play,
  events,
  game,
  players,
  situation,
  previousSituation,
  previousPlay,
  previousEvents = [],
  followingPlay,
  followingEvents = [],
}: {
  play: Play;
  events: readonly Event[];
  game: Game;
  players: readonly Player[];
  situation?: PlaySituation;
  previousSituation?: PlaySituation;
  previousPlay?: Play;
  previousEvents?: readonly Event[];
  followingPlay?: Play;
  followingEvents?: readonly Event[];
}): PlayOutcome {
  const fail = (message: string): never => {
    throw new RangeError(`${play.gameId}:${play.playId} ${play.playType}: ${message}`);
  };
  if (play.playType === 'clock') {
    checkClockEvents(events, play.possessionTeamId);
    return {
      gameId: play.gameId,
      playId: play.playId,
      possessionTeamIdAfterEvents: play.possessionTeamId,
      touchdownTeamId: null,
    };
  }
  if (events.some(event => isClockEventName(event.eventName) || event.eventName === 'endOfPeriod'))
    fail('Clock Events require a Clock Play');
  const actions = events.filter(e => !penaltyEventNames.has(e.eventName));
  const other = (team: TeamId) => opposingTeamOf(game, team);
  const hasFollowingFumble = followingPlay?.playType === 'fumble' && followingEvents[0]?.eventName === 'fumble';
  const returnMovement = (name: string | undefined) =>
    name !== undefined && (name.endsWith('Return') || name === 'fumbleRecovered');
  const openReturn =
    hasFollowingFumble ||
    (hasAttachedEnforcement({
      action: play,
      actionEvents: events,
      enforcement: followingPlay,
      enforcementEvents: followingEvents,
    }) &&
      actions.at(-1)?.eventName.endsWith('Return') === true);
  // A Penalty Play that cancels a two-point conversion keeps its outcome Event, which identifies the attempt.
  const conversion =
    play.playType === 'twoPointConversion' ||
    actions.some(
      event => event.eventName === 'twoPointConversionGood' || event.eventName === 'twoPointConversionFailed',
    );
  const effective = actions.filter(e => e.isRecorded);
  const actionContext = {
    events: actions,
    possessionTeamId: play.possessionTeamId,
    opposingTeamId: other(play.possessionTeamId),
  };
  let shared: ReturnType<typeof interpretAction<Event>> | ReturnType<typeof interpretConversion<Event>> | undefined;
  const fullyRecorded = actions.every(event => event.isRecorded);
  const isPlayer = (id: PlayerId | null, check: (player: Player) => boolean) =>
    players.some(player => player.playerId === id && check(player));
  const isSpecialist = (player: Player) => player.detailedPosition === 'K' || player.detailedPosition === 'P';
  const initialYardsToGoal = fullyRecorded ? situation?.initialYardsToGoal : undefined;
  if (conversion || actions.some(event => event.eventName === 'extraPointKick')) {
    shared = interpretConversion({
      ...actionContext,
      conversionType: conversion ? 'twoPointConversion' : 'extraPoint',
      initialYardsToGoal,
    });
    if (shared.playType === 'extraPoint') {
      if (!isPlayer(shared.snapperId, player => player.position === 'OL')) fail('Expected OL Player');
      if (!isPlayer(shared.kickerId, isSpecialist)) fail('Expected K or P specialist');
    } else {
      if (!isPlayer(shared.quarterback, player => player.detailedPosition === 'QB')) fail('Expected QB Player');
      if (!isPlayer(shared.snapperId, player => player.position === 'OL')) fail('Expected OL Player');
    }
  } else if (actions.length) {
    const first = actions[0]?.eventName;
    const entry: ActionEntry =
      first === 'kickoff'
        ? 'kickoff'
        : first === 'onsideKick'
          ? 'onsideKick'
          : first === 'fumble'
            ? 'continuation'
            : actions.some(event => event.eventName === 'punt')
              ? 'punt'
              : actions.some(event => event.eventName === 'fieldGoalKick')
                ? 'fieldGoal'
                : 'snap';
    shared = interpretAction({ ...actionContext, entry, openEnd: openReturn, initialYardsToGoal });
    if (shared.groups.length > 1) fail('Lost fumble during return requires a separate Fumble Play');
    const { quarterback, center, kick } = shared;
    const intercepted = actions.some(event => event.eventName === 'interception');
    if (quarterback !== null && !isPlayer(quarterback, player => intercepted || player.detailedPosition === 'QB'))
      fail('Expected QB Player');
    if (center !== null && !isPlayer(center, player => player.position === 'OL')) fail('Expected OL Player');
    if (kick && !isPlayer(kick.kickerId, isSpecialist)) fail('Expected K or P specialist');
    if (kick?.snapperId && !isPlayer(kick.snapperId, player => player.position === 'OL')) fail('Expected OL Player');
  }
  const group = shared && 'groups' in shared ? shared.groups[0] : undefined;
  const interpreted = group ?? (shared && 'playType' in shared ? shared : undefined);

  let possession = play.possessionTeamId;
  let historicalPossession = possession;
  let touchdownTeamId: TeamId | null = null;
  for (const e of events) {
    const expected =
      e.eventName === 'penaltyAccepted' || e.eventName === 'penaltyDeclined' || e.eventName === 'penaltiesOffset'
        ? possession
        : historicalPossession;
    if (e.possessionTeamId !== expected) fail(`${e.eventName} has incorrect pre-Event possession`);
    if (e.eventName === 'possessionChange') {
      historicalPossession = other(historicalPossession);
      if (e.isRecorded) possession = other(possession);
    }
  }
  if (shared && 'score' in shared && shared.score !== null) {
    const { score } = shared;
    if (typeof score === 'object' && score.kind === 'touchdown') touchdownTeamId = score.teamId;
  }
  if (
    hasFollowingFumble &&
    (followingPlay?.possessionTeamId !== possession || !returnMovement(actions.at(-1)?.eventName))
  )
    fail('Continuation Fumble must follow return movement by its Possession Team');
  if (shared) for (const action of actions) checkActionDetails({ action, game, players });
  let net = group?.yardGain ?? 0;
  if (group?.touchback && ['rush', 'pass', 'interception', 'fumble'].includes(play.playType)) {
    if (!situation || situation.endingYardsToGoal === undefined)
      return fail('Touchback requires awarded field position');
    net =
      situation.initialYardsToGoal -
      (possession === play.possessionTeamId ? situation.endingYardsToGoal : 100 - situation.endingYardsToGoal);
  }
  const finalOutcome = [...events].reverse().find(e => penaltyEventNames.has(e.eventName) && e.eventName !== 'flag');
  if (finalOutcome && finalOutcome !== events.at(-1)) fail('Final penalty outcome must end its containing Play');
  const accepted = events.find(e => e.eventName === 'penaltyAccepted');
  const offset = events.some(e => e.eventName === 'penaltiesOffset');
  const attachedToPrevious = hasAttachedEnforcement({
    action: previousPlay,
    actionEvents: previousEvents,
    enforcement: play,
    enforcementEvents: events,
  });
  const previousFlags = attachedToPrevious ? previousEvents.filter(e => e.eventName === 'flag') : [];
  const flags = [...previousFlags, ...events.filter(e => e.eventName === 'flag')];
  if (play.playType === 'penalty') {
    if (!accepted && !offset) fail('Penalty Play requires accepted or offsetting outcome');
    if (actions.length && effective.some(e => e.eventName === 'possessionChange'))
      fail('Effective turnover must be split from Penalty Play');
    if (accepted?.eventDetails === 'kickEndOrFoulSpot') {
      // NFLRB 9-5-1-Item 4: enforcement follows the Punt it belongs to, from the worse spot for the receivers.
      const flag = previousFlags.find(e => e.eventYards !== null);
      const fouler = flag && foulingTeam(flag, other);
      if (!flag || !fouler || !previousPlay)
        fail('kickEndOrFoulSpot requires a separate Penalty Play after its Punt, with the foul spot on the flag');
      const kicking = (previousPlay as Play).possessionTeamId;
      const facts = { events: previousEvents, flag: flag as Event, accepted, foulingTeamId: fouler as TeamId };
      let enforced: number | undefined;
      try {
        checkKickEndOrFoulSpot({ ...facts, kickingTeamId: kicking });
        if (previousSituation)
          enforced = kickEndOrFoulSpotYardsToGoal({
            ...facts,
            actionStart: { possessionTeamId: kicking, yardsToGoal: previousSituation.initialYardsToGoal },
          });
      } catch (error) {
        fail((error as Error).message);
      }
      if (enforced !== undefined && situation && play.yardGain !== situation.initialYardsToGoal - enforced)
        fail('Penalty Play Yard Gain must move the ball to the enforced spot');
    } else if (accepted?.eventDetails === 'spotFoul') {
      // Spec Q9: the ball moves from the Play's starting spot to the foul spot, then by the accepted yards.
      const flag = flags.find(e => e.eventYards !== null);
      const start = flag && previousFlags.includes(flag) ? previousSituation : situation;
      const startTeam = flag && previousFlags.includes(flag) ? previousPlay?.possessionTeamId : play.possessionTeamId;
      if (flag && start && startTeam && situation) {
        let enforced: number | undefined;
        try {
          enforced = spotFoulYardsToGoal({
            flag,
            accepted,
            actionStart: { possessionTeamId: startTeam, yardsToGoal: start.initialYardsToGoal },
          });
        } catch (error) {
          fail((error as Error).message);
        }
        if (play.yardGain !== situation.initialYardsToGoal - (enforced ?? 0))
          fail('Penalty Play Yard Gain must move the ball to the enforced spot from the foul spot');
      }
    } else if (play.yardGain !== (offset ? 0 : accepted?.eventYards))
      fail('Penalty Play Yard Gain must equal actual enforcement');
    const named = flags.flatMap(e => [e.mainPlayerId, e.relatedPlayerId]).filter(id => id !== null);
    const expectedMain =
      named.find(id => players.some(p => p.playerId === id && p.teamId === play.possessionTeamId)) ?? null;
    const expectedRelated =
      named.find(id => players.some(p => p.playerId === id && p.teamId === other(play.possessionTeamId))) ?? null;
    if (offset) {
      if (play.mainPlayerId !== expectedMain || play.relatedPlayerId !== expectedRelated)
        fail('Offsetting Play must identify both named foulers');
    } else {
      const summary = [play.mainPlayerId, play.relatedPlayerId].filter(id => id !== null);
      if (summary.length !== (named.length ? 1 : 0) || summary.some(id => !named.includes(id)))
        fail('Penalty Play must identify its fouler');
    }
  } else {
    if (!actions.length) fail('Action Play requires action Events');
    if (accepted || offset) fail('Accepted or offsetting enforcement requires a Penalty Play');
    const expectedType = interpreted?.playType;
    if (play.playType !== expectedType) fail(`Recorded Play Type must be ${expectedType}`);
    if (
      actions[0]?.eventName === 'fumble' &&
      (!previousPlay || !isContinuationFumble({ play, events, previousPlay, previousEvents }))
    )
      fail('Continuation Fumble requires a preceding return Play');
    if (play.mainPlayerId !== interpreted?.mainPlayerId || play.relatedPlayerId !== interpreted?.relatedPlayerId)
      fail('Incorrect Main/Related Player assignment');
    if (['rush', 'pass', 'interception', 'fumble'].includes(play.playType)) {
      if (play.yardGain !== net) fail('Incorrect net Play Yard Gain');
    } else if (effective.some(e => e.eventName === 'fieldGoalGood')) {
      if (
        play.yardGain === null ||
        play.yardGain <= 0 ||
        (situation?.fieldGoalDistance !== undefined && play.yardGain !== situation.fieldGoalDistance)
      )
        fail('Good Field Goal requires NFL kick distance');
    } else if (play.yardGain !== null) fail('Play Yard Gain must be null');
  }
  return { gameId: play.gameId, playId: play.playId, possessionTeamIdAfterEvents: possession, touchdownTeamId };
}

/** A continuation boundary is proved by adjacent recorded return movement, not by Play Type alone. */
export function isContinuationFumble({
  play,
  events,
  previousPlay,
  previousEvents,
}: {
  play: Play;
  events: readonly Event[];
  previousPlay?: Play;
  previousEvents: readonly Event[];
}): boolean {
  const first = [...events].sort((a, b) => a.eventOrder - b.eventOrder)[0];
  const last = [...previousEvents]
    .sort((a, b) => b.eventOrder - a.eventOrder)
    .find(e => !penaltyEventNames.has(e.eventName));
  return (
    play.playType === 'fumble' &&
    play.driveNumber === null &&
    first?.eventName === 'fumble' &&
    first.isRecorded &&
    previousPlay?.gameId === play.gameId &&
    previousPlay.playId === play.playId - 1 &&
    ['interception', 'fumble', 'punt', 'kickoff', 'fieldGoal'].includes(previousPlay.playType) &&
    last?.isRecorded === true &&
    [
      'interceptionReturn',
      'fumbleReturn',
      'puntReturn',
      'kickoffReturn',
      'fieldGoalReturn',
      'fumbleRecovered',
    ].includes(last.eventName) &&
    last.possessionTeamId === play.possessionTeamId &&
    (last.mainPlayerId ?? last.relatedPlayerId) === first.mainPlayerId
  );
}
