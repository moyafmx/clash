import type { PlayerId, PlayerInvolvement, TeamId } from '../football-entities.ts';
import { readCompletionOrSack, readSnapOpening, readTackleEnding } from './scrimmage-readers.ts';
import { type EventFacts, expectShape, type RecordedAction } from './shape.ts';

export type ActionEnding =
  | 'kneel'
  | 'passIncomplete'
  | 'tackleInbounds'
  | 'playerOutbounds'
  | 'touchdown'
  | 'safety'
  | 'touchback'
  | 'recoveryTackle'
  | 'fairCatch'
  | 'puntDowned'
  | 'puntOutbounds'
  | 'blocked'
  | 'fieldGoalGood'
  | 'fieldGoalMissed'
  | 'continues';

export type ActionEntry = 'snap' | 'continuation' | 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal';

/** One Play record's share of an action: the original Play, or a continuation Fumble after a lost return fumble. */
export type ActionGroup<T extends EventFacts> = PlayerInvolvement & {
  playType: 'rush' | 'pass' | 'interception' | 'fumble' | 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal';
  events: readonly T[];
  possessionTeamId: TeamId;
  /** Effective movement in this group's starting Team direction; a touchback's Yard Gain uses the award instead. */
  yardGain: number;
  ending: ActionEnding;
  touchback: boolean;
};

/** Kick facts that the Events alone establish; the Rulebook turns them into awards. */
export interface KickFacts {
  holderDepth?: number;
  kickerId: PlayerId;
  snapperId: PlayerId | null;
  /** Kickoff only: a historical Kickoff may lack the first-touch Event. */
  firstTouch?: 'unknown' | 'landingZone' | 'outsideLandingZone';
  /** A missed Field Goal return starts at the receiving Team's goal line (Clash convention). */
  returnFromGoalLine: boolean;
}

export interface ActionInterpretation<T extends EventFacts> {
  groups: readonly [ActionGroup<T>, ...ActionGroup<T>[]];
  possessionTeamId: TeamId;
  quarterback: PlayerId | null;
  center: PlayerId | null;
  kick?: KickFacts;
  /** Effective movement in the starting Team's direction across every group. */
  movement: number;
  endingPossessionTeamId: TeamId;
  /** Effective changes of possession during the action. */
  possessionChanges: number;
  ending: ActionEnding;
  score: { kind: 'touchdown' | 'safety' | 'fieldGoal'; teamId: TeamId } | null;
}

/**
 * Interprets one completed action, or a stored continuation Fumble, as consecutive Play groups.
 * A lost fumble by a returner closes the current group and starts a continuation Fumble at that fumble (ADR-0004).
 * `openEnd` lets a stored row stop after return movement when its continuation or enforcement row follows.
 */
export function interpretAction<T extends EventFacts>(
  context: RecordedAction<T> & {
    startingPlayType?: 'rush' | 'pass';
    initialYardsToGoal?: number;
    entry?: ActionEntry;
    openEnd?: boolean;
  },
): ActionInterpretation<T> {
  const {
    events,
    possessionTeamId: start,
    opposingTeamId,
    startingPlayType,
    entry = 'snap',
    openEnd = false,
  } = context;
  const initialYardsToGoal = entry === 'continuation' ? undefined : context.initialYardsToGoal;
  /** Field-position origin in the starting Team's direction; a missed Field Goal return resets it to the goal line. */
  let origin = initialYardsToGoal;
  let kick: KickFacts | undefined;
  const other = (team: TeamId) => (team === start ? opposingTeamId : start);
  let index = 0;
  let historical = start;
  let effective = start;
  let actionMovement = 0;
  let possessionChanges = 0;
  let score: ActionInterpretation<T>['score'] = null;
  const groups: ActionGroup<T>[] = [];
  const noRelatedPlayer = { relatedPlayerId: null, relatedPlayerTeamId: null };

  interface OpenGroup {
    from: number;
    team: TeamId;
    movement: number;
    fumbles: number;
    inReturn: boolean;
    continuation: boolean;
    kick: boolean;
    playType: ActionGroup<T>['playType'];
    participants: PlayerInvolvement;
    turnover?: { playType: 'interception' | 'fumble'; players: PlayerInvolvement };
    touchback: boolean;
  }
  let group: OpenGroup = {
    from: 0,
    team: start,
    movement: 0,
    fumbles: 0,
    inReturn: false,
    continuation: entry === 'continuation',
    kick: entry !== 'snap' && entry !== 'continuation',
    playType: entry === 'snap' || entry === 'continuation' ? 'rush' : entry,
    participants: { mainPlayerId: null, ...noRelatedPlayer },
    touchback: false,
  };

  function verify(event: T | undefined, name?: string): T {
    if (!event || (name !== undefined && event.eventName !== name)) throw new RangeError(`Expected ${name}`);
    if (event.possessionTeamId !== historical)
      throw new RangeError(`${event.eventName} has incorrect pre-Event possession`);
    return event;
  }
  const take = (name: string) => verify(events[index++], name);
  function move(event: T) {
    if (event.eventYards === null) throw new RangeError(`${event.eventName} requires movement Event Yards`);
    if (!event.isRecorded) return;
    group.movement += (event.possessionTeamId === group.team ? 1 : -1) * event.eventYards;
    actionMovement += (event.possessionTeamId === start ? 1 : -1) * event.eventYards;
  }
  function changePossession(recoverer: PlayerId | null) {
    const change = take('possessionChange');
    expectShape(
      change,
      { main: null, related: recoverer, yards: null },
      'Incorrect possessionChange Players or Event Yards',
    );
    if (recoverer !== null && change.relatedPlayerTeamId !== other(historical))
      throw new RangeError('possessionChange must name the gaining Player');
    historical = other(historical);
    if (change.isRecorded) {
      effective = other(effective);
      possessionChanges++;
    }
    return change;
  }
  function turnover(event: T, value: OpenGroup['turnover']) {
    if (event.isRecorded && !group.turnover && !group.kick) group.turnover = value;
  }
  function close(ending: ActionEnding) {
    const { from, team, continuation, turnover: lost } = group;
    groups.push({
      playType: continuation ? 'fumble' : (lost?.playType ?? group.playType),
      events: events.slice(from, index),
      possessionTeamId: team,
      ...(lost?.players ?? group.participants),
      yardGain: group.movement,
      ending,
      touchback: group.touchback,
    });
  }
  function scoreTouchdown(event: T) {
    if (event.isRecorded) score = { kind: 'touchdown', teamId: effective };
  }
  /** The goal-line bounds for own-recovery movement, from the starting Team's spot. */
  function checkRecoveryReach({ scoring }: { scoring: boolean }) {
    if (origin === undefined) return;
    const remaining = historical === start ? origin - actionMovement : 100 - origin + actionMovement;
    if (remaining <= 0 ? remaining !== 0 || !scoring : scoring)
      throw new RangeError('Recovery movement must end at the goal line exactly when scoring');
    if (remaining >= 100) throw new RangeError('Own-recovery safeties are excluded');
  }
  function ending(carrier: PlayerId) {
    const from = index;
    const stop = readTackleEnding(events, index, carrier, other(historical));
    for (let at = from; at < stop.index; at++) verify(events[at]);
    index = stop.index;
    if (stop.ending.eventName === 'touchdown') scoreTouchdown(stop.ending);
    return stop.ending;
  }
  /** After return movement: a split, an own-recovered fumble, or an ending. */
  function afterReturn(returner: PlayerId, interception?: T) {
    if (index === events.length && openEnd) return close('continues');
    if (events[index]?.eventName === 'fumble') {
      if (events[index + 1]?.eventName === 'fumbleLost') return split(returner);
      return recoverFumble(returner, 'return');
    }
    if (interception && events[index]?.eventName === 'touchback') return interceptionTouchback(returner, interception);
    const stop = ending(returner);
    if (interception && stop.eventName === 'tackleInbounds' && events[index]?.eventName === 'touchback')
      return interceptionTouchback(returner, interception);
    close(stop.eventName);
  }
  function interceptionTouchback(interceptor: PlayerId, returned: T) {
    if (returned.eventYards !== 0) throw new RangeError('interceptionReturn has incorrect Event Yards');
    const touchback = take('touchback');
    expectShape(
      touchback,
      { main: interceptor, related: null, yards: null },
      'Interception touchback must name the interceptor',
    );
    group.touchback = touchback.isRecorded;
    close('touchback');
  }
  function split(returner: PlayerId) {
    close('continues');
    group = {
      from: index,
      team: historical,
      movement: 0,
      fumbles: 0,
      inReturn: false,
      continuation: true,
      kick: false,
      playType: 'fumble',
      participants: { mainPlayerId: returner, ...noRelatedPlayer },
      touchback: false,
    };
    recoverFumble(returner, 'original');
  }

  function recoverFumble(carrier: PlayerId, mode: 'original' | 'return') {
    if (++group.fumbles > 2) throw new RangeError('At most two fumbles are allowed');
    const loss = take('fumble');
    if (
      loss.mainPlayerId !== carrier ||
      (loss.relatedPlayerId !== null && loss.relatedPlayerTeamId !== other(historical))
    )
      throw new RangeError('Incorrect Main/Related Player assignment');
    if (events[index - 2]?.eventName === 'dropback') {
      if (loss.eventYards === null || loss.eventYards < -10 || loss.eventYards > -2)
        throw new RangeError('Direct dropback fumble requires a loss of two through ten yards');
      move(loss);
    } else if (loss.eventYards !== null) throw new RangeError('fumble has incorrect Event Yards');
    const original = mode === 'original' && !group.continuation;
    if (group.continuation && events[index]?.eventName !== 'fumbleLost' && group.fumbles === 1)
      throw new RangeError('Continuation Fumble requires a lost fumble');
    if (events[index]?.eventName === 'possessionChange' && original) {
      const change = changePossession(null);
      turnover(change, { playType: 'fumble', players: { mainPlayerId: carrier, ...noRelatedPlayer } });
      const touchback = take('touchback');
      expectShape(touchback, { main: null, related: null, yards: null }, 'Unrecovered fumble touchback has no Players');
      group.touchback = touchback.isRecorded;
      return close('touchback');
    }
    const recovery = events[index];
    if (recovery?.eventName === 'fumbleRecovered') {
      take('fumbleRecovered');
      expectShape(
        recovery,
        { main: null, related: 'present', relatedTeam: historical },
        'Own recovery must name a recoverer on the fumbling Team',
      );
      const recoverer = recovery.relatedPlayerId;
      if (recovery.eventYards === null) throw new RangeError('Own recovery requires signed Event Yards');
      move(recovery);
      const scoring = events[index]?.eventName === 'touchdown';
      if (recovery.eventYards < 0 && scoring) throw new RangeError('Backward recovery movement cannot score directly');
      if (recovery.isRecorded) checkRecoveryReach({ scoring: scoring });
      if (index === events.length && openEnd && group.inReturn) return close('continues');
      if (events[index]?.eventName === 'fumble') {
        if (group.inReturn && events[index + 1]?.eventName === 'fumbleLost') return split(recoverer);
        return recoverFumble(recoverer, 'return');
      }
      const next = events[index];
      if (recovery.eventYards === 0 && next?.eventName === 'tackleInbounds' && next.mainPlayerId === null) {
        const tackle = take('tackleInbounds');
        expectShape(tackle, { related: null, yards: null }, 'A recovery tackle has no Players or Event Yards');
        return close('recoveryTackle');
      }
      return close(ending(recoverer).eventName);
    }
    if (recovery?.eventName !== 'fumbleLost') throw new RangeError('Expected fumble recovery');
    take('fumbleLost');
    expectShape(
      recovery,
      { main: null, related: 'present', relatedTeam: other(historical), yards: null },
      'A lost fumble must name an opposing recoverer',
    );
    const recoverer = recovery.relatedPlayerId;
    turnover(recovery, {
      playType: 'fumble',
      players: { mainPlayerId: carrier, relatedPlayerId: recoverer, relatedPlayerTeamId: other(historical) },
    });
    changePossession(recoverer);
    if (original && events[index]?.eventName === 'touchback') {
      const touchback = take('touchback');
      expectShape(
        touchback,
        { main: recoverer, related: null, yards: null },
        'Recovered fumble touchback must name the recoverer',
      );
      group.touchback = touchback.isRecorded;
      return close('touchback');
    }
    if (mode !== 'original') {
      const tackle = take('tackleInbounds');
      expectShape(
        tackle,
        { main: null, related: null, yards: null },
        'A recovery tackle has no Players or Event Yards',
      );
      return close('recoveryTackle');
    }
    const returned = take('fumbleReturn');
    expectShape(returned, { main: recoverer, related: null }, 'fumbleReturn must name the recoverer');
    move(returned);
    group.inReturn = true;
    afterReturn(recoverer);
  }

  function noPlayers(event: T) {
    expectShape(event, { main: null, related: null, yards: null }, `${event.eventName} has no Players or Event Yards`);
  }
  /** Free kicks and scrimmage kicks with their documented outcomes; returns reuse the scrimmage return readers. */
  function readKick(kind: 'kickoff' | 'onsideKick' | 'punt' | 'fieldGoal') {
    if (kind === 'kickoff' || kind === 'onsideKick') return readFreeKick(kind);
    const snap = take('snap');
    expectShape(
      snap,
      { main: 'present', related: 'present', relatedTeam: start, yards: null },
      'snap requires related Player on the kicking Team',
    );
    const kickName = kind === 'punt' ? 'punt' : 'fieldGoalKick';
    const kicked = take(kickName);
    expectShape(kicked, { main: 'present', related: null }, `${kickName} must name the kicker`);
    const kicker = kicked.mainPlayerId;
    if (kind === 'punt' && snap.mainPlayerId !== kicker) throw new RangeError('Punter must receive the Snap');
    kick = { kickerId: kicker, snapperId: snap.relatedPlayerId, returnFromGoalLine: false };
    group.participants = { mainPlayerId: kicker, ...noRelatedPlayer };
    const blockName = kind === 'punt' ? 'puntBlocked' : 'fieldGoalBlocked';
    if (kind === 'fieldGoal') kick.holderDepth = -(kicked.eventYards ?? -7);
    if (events[index]?.eventName === blockName) {
      // The receiving Team takes the ball at the punter's or holder's depth, never behind the kicking Team's 1.
      const depth = kind === 'punt' ? 15 : kicked.eventYards === -7 ? 7 : 8;
      const spot = initialYardsToGoal === undefined ? undefined : -Math.min(depth, 99 - initialYardsToGoal);
      if (
        kicked.eventYards === null ||
        kicked.eventYards > 0 ||
        kicked.eventYards < -depth ||
        (spot !== undefined && kicked.isRecorded && kicked.eventYards !== spot)
      )
        throw new RangeError(
          `Blocked ${kind} must end ${kind === 'punt' ? 15 : '7 or 8'} yards behind the line or at the kicking Team's 1-yard line`,
        );
      move(kicked);
      const block = take(blockName);
      expectShape(
        block,
        { main: kicker, related: 'present', relatedTeam: opposingTeamId, yards: null },
        `${blockName} must name the kicker and an opposing blocker`,
      );
      group.participants = {
        mainPlayerId: kicker,
        relatedPlayerId: block.relatedPlayerId,
        relatedPlayerTeamId: opposingTeamId,
      };
      changePossession(null);
      return close('blocked');
    }
    if (kind === 'fieldGoal') {
      if (kicked.eventYards !== null) {
        const depth = initialYardsToGoal === undefined ? undefined : Math.min(8, 99 - initialYardsToGoal);
        if (kicked.eventYards > 0 || kicked.eventYards < -8 || (depth !== undefined && kicked.eventYards !== -depth))
          throw new RangeError('fieldGoalKick has incorrect Event Yards');
      }
      const result = events[index];
      if (result?.eventName !== 'fieldGoalGood' && result?.eventName !== 'fieldGoalMissed')
        throw new RangeError('Expected a Field Goal result');
      take(result.eventName);
      expectShape(result, { main: kicker, related: null, yards: null }, `${result.eventName} must name the kicker`);
      if (result.eventName === 'fieldGoalGood') {
        if (result.isRecorded) score = { kind: 'fieldGoal', teamId: start };
        return close('fieldGoalGood');
      }
      if (events[index]?.eventName !== 'possessionChange') return close('fieldGoalMissed');
      const returner = events[index]?.relatedPlayerId ?? null;
      if (returner === null) throw new RangeError('possessionChange must name the gaining Player');
      changePossession(returner);
      // Clash starts every missed Field Goal return at the receiving Team's goal line.
      origin = actionMovement;
      kick.returnFromGoalLine = true;
      return readReturn('fieldGoalReturn', returner);
    }
    if (kicked.eventYards === null) throw new RangeError('punt requires movement Event Yards');
    move(kicked);
    const outcome = events[index + 1];
    if (outcome?.eventName === 'touchback' || outcome?.eventName === 'puntOutbounds') {
      changePossession(null);
      take(outcome.eventName);
      expectShape(outcome, { main: null, related: kicker, yards: null }, `${outcome.eventName} must name the punter`);
      if (outcome.eventName === 'puntOutbounds') return close('puntOutbounds');
      if (initialYardsToGoal !== undefined && kicked.isRecorded && kicked.eventYards !== initialYardsToGoal)
        throw new RangeError('Punt touchback distance must end at the goal line');
      group.touchback = outcome.isRecorded;
      return close('touchback');
    }
    if (outcome?.eventName === 'puntDowned') {
      changePossession(null);
      take('puntDowned');
      expectShape(
        outcome,
        { main: null, related: 'present', relatedTeam: start, yards: null },
        'puntDowned must name the kicking Team Player',
      );
      group.participants = {
        mainPlayerId: kicker,
        relatedPlayerId: outcome.relatedPlayerId,
        relatedPlayerTeamId: start,
      };
      return close('puntDowned');
    }
    const receiver = events[index]?.relatedPlayerId ?? null;
    if (receiver === null) throw new RangeError('possessionChange must name the gaining Player');
    changePossession(receiver);
    group.participants = { mainPlayerId: kicker, relatedPlayerId: receiver, relatedPlayerTeamId: opposingTeamId };
    if (events[index]?.eventName === 'fairCatch') {
      const caught = take('fairCatch');
      expectShape(caught, { main: receiver, related: null, yards: null }, 'fairCatch must name the receiver');
      return close('fairCatch');
    }
    return readReturn('puntReturn', receiver);
  }
  function readReturn(name: string, returner: PlayerId) {
    const returned = take(name);
    if (returned.mainPlayerId !== returner || returned.relatedPlayerId !== null)
      throw new RangeError(`${name} must name the returner`);
    move(returned);
    group.inReturn = true;
    afterReturn(returner);
  }
  function readFreeKick(kind: 'kickoff' | 'onsideKick') {
    const kicking = kind === 'kickoff' ? opposingTeamId : start;
    const kicked = take(kind);
    expectShape(
      kicked,
      { main: null, related: 'present', relatedTeam: kicking, yards: 'present' },
      kind === 'kickoff'
        ? 'Kickoff requires the opposing kicker and kick travel'
        : 'Onside Kick requires its kicker and kick travel',
    );
    const kicker = kicked.relatedPlayerId;
    move(kicked);
    kick = { kickerId: kicker, snapperId: null, returnFromGoalLine: false };
    if (kind === 'onsideKick') {
      group.participants = { mainPlayerId: kicker, ...noRelatedPlayer };
      const kept = events[index]?.eventName === 'onsideKickSuccessful';
      const outcome = take(kept ? 'onsideKickSuccessful' : 'onsideKickFailed');
      const recoveringTeam = kept ? start : opposingTeamId;
      expectShape(
        outcome,
        { main: null, related: 'present', relatedTeam: recoveringTeam, yards: null },
        `${outcome.eventName} must name the recoverer`,
      );
      const recoverer = outcome.relatedPlayerId;
      if (recoverer !== kicker)
        group.participants = { mainPlayerId: kicker, relatedPlayerId: recoverer, relatedPlayerTeamId: recoveringTeam };
      if (kept) {
        noPlayers(take('tackleInbounds'));
        return close('recoveryTackle');
      }
      changePossession(recoverer);
      const returned = take('onsideKickReturn');
      expectShape(returned, { main: recoverer, related: null }, 'onsideKickReturn must name the recoverer');
      move(returned);
      return close(ending(recoverer).eventName);
    }
    group.participants = { mainPlayerId: null, relatedPlayerId: kicker, relatedPlayerTeamId: kicking };
    kick.firstTouch = 'unknown';
    if (events[index]?.eventName === 'kickFirstTouch') {
      const touch = take('kickFirstTouch');
      noPlayers(touch);
      kick.firstTouch = touch.eventDetails === 'landingZone' ? 'landingZone' : 'outsideLandingZone';
    }
    const next = events[index];
    if (next?.eventName === 'touchback') {
      take('touchback');
      expectShape(
        next,
        { main: null, related: kicker, yards: null },
        'Touchback must name the kicker and have null Event Yards',
      );
      group.touchback = next.isRecorded;
      return close('touchback');
    }
    if (next?.eventName === 'fairCatch') {
      take('fairCatch');
      expectShape(next, { main: 'present', related: null, yards: null }, 'fairCatch must name the receiver');
      group.participants = { mainPlayerId: next.mainPlayerId, relatedPlayerId: kicker, relatedPlayerTeamId: kicking };
      return close('fairCatch');
    }
    const returner = next?.mainPlayerId ?? null;
    if (next?.eventName !== 'kickoffReturn' || returner === null) throw new RangeError('Missing kickoff outcome');
    group.participants = { mainPlayerId: returner, relatedPlayerId: kicker, relatedPlayerTeamId: kicking };
    readReturn('kickoffReturn', returner);
  }

  if (entry === 'continuation') {
    const first = events[0];
    if (first?.eventName !== 'fumble' || first.mainPlayerId === null)
      throw new RangeError('Continuation Fumble must start with fumble');
    group.participants = { mainPlayerId: first.mainPlayerId, ...noRelatedPlayer };
    recoverFumble(first.mainPlayerId, 'original');
  } else if (entry !== 'snap') {
    readKick(entry);
  } else {
    const opened = readSnapOpening(events, start);
    const { quarterback: qb, opening } = opened;
    for (let at = 0; at < opened.index; at++) verify(events[at]);
    index = opened.index;
    let carrier = opened.carrier;
    group.participants = opened.participants;
    if (startingPlayType === 'pass' && opening?.eventName !== 'dropback')
      throw new RangeError('A Pass requires a dropback');
    const dropback = opening?.eventName === 'dropback';
    const candidate = events[index];
    if (!candidate || candidate.mainPlayerId !== carrier) throw new RangeError('Missing scrimmage movement or result');
    const action = verify(candidate);
    group.playType = dropback && action.eventName !== 'run' ? 'pass' : 'rush';
    if (group.playType === 'pass' && startingPlayType === 'rush') throw new RangeError('Invalid completion or sack');

    if (action.eventName === 'passIncomplete') {
      index++;
      if (
        !dropback ||
        (action.relatedPlayerId !== null && action.relatedPlayerTeamId !== start) ||
        index !== events.length
      )
        throw new RangeError('Invalid incomplete Pass');
      if (action.relatedPlayerId !== null)
        group.participants = { mainPlayerId: qb, relatedPlayerId: action.relatedPlayerId, relatedPlayerTeamId: start };
      close('passIncomplete');
    } else if (action.eventName === 'fumble') {
      if (!dropback) throw new RangeError('Expected a supported scrimmage action');
      recoverFumble(qb, 'original');
    } else if (action.eventName === 'kneel') {
      index++;
      if (
        action.relatedPlayerId !== null ||
        opening !== action ||
        index !== events.length ||
        (action.eventYards !== -1 && action.eventYards !== -2)
      )
        throw new RangeError('Invalid kneel');
      if (initialYardsToGoal !== undefined && initialYardsToGoal - action.eventYards >= 100)
        throw new RangeError('Kneel cannot reach the offense own goal line');
      move(action);
      close('kneel');
    } else if (action.eventName === 'interception') {
      index++;
      const interceptor = action.relatedPlayerId;
      if (!dropback || interceptor === null || action.relatedPlayerTeamId !== opposingTeamId)
        throw new RangeError('Invalid interception');
      if (action.eventYards === null) throw new RangeError('interception requires movement Event Yards');
      if (initialYardsToGoal !== undefined && action.isRecorded && action.eventYards > initialYardsToGoal)
        throw new RangeError('Interception distance cannot exceed the goal line');
      move(action);
      group.participants = { mainPlayerId: qb, relatedPlayerId: interceptor, relatedPlayerTeamId: opposingTeamId };
      turnover(action, { playType: 'interception', players: group.participants });
      changePossession(interceptor);
      const returned = take('interceptionReturn');
      if (returned.mainPlayerId !== interceptor || returned.relatedPlayerId !== null)
        throw new RangeError('interceptionReturn must name the interceptor');
      move(returned);
      group.inReturn = true;
      afterReturn(interceptor, returned);
    } else {
      index++;
      expectShape(action, { yards: 'present' }, 'Scrimmage movement requires Event Yards');
      if (action.eventName === 'run') {
        if (action.relatedPlayerId !== null) throw new RangeError('A run has no Related Player');
      } else if (action.eventName === 'passComplete' || action.eventName === 'sack') {
        group.participants = readCompletionOrSack(action, {
          dropback,
          quarterback: qb,
          offense: start,
          defense: opposingTeamId,
        });
        if (action.eventName === 'passComplete') carrier = group.participants.relatedPlayerId;
      } else throw new RangeError('Expected a supported scrimmage action');
      move(action);
      if (events[index]?.eventName === 'fumble') recoverFumble(carrier, 'original');
      else {
        const stop = ending(carrier);
        const safety = events[index]?.eventName === 'safety' ? take('safety') : undefined;
        if (index !== events.length) throw new RangeError('Invalid scrimmage ending');
        if (action.eventName === 'sack' && stop.eventName !== 'tackleInbounds')
          throw new RangeError('Sack requires inbounds tackle');
        if (
          safety &&
          (stop.eventName !== 'tackleInbounds' ||
            safety.mainPlayerId !== carrier ||
            safety.relatedPlayerId !== null ||
            safety.eventYards !== null)
        )
          throw new RangeError('Invalid safety ending');
        if (safety?.isRecorded) score = { kind: 'safety', teamId: other(start) };
        close(safety ? 'safety' : stop.eventName);
      }
    }
  }
  if (index !== events.length) throw new RangeError('Unexpected trailing Event');
  const [first, ...rest] = groups;
  if (!first) throw new RangeError('Missing scrimmage movement or result');
  const last = groups.at(-1) ?? first;
  const snap = entry === 'snap' ? events[0] : undefined;
  return {
    groups: [first, ...rest],
    possessionTeamId: start,
    quarterback: snap?.mainPlayerId ?? null,
    center: snap?.relatedPlayerId ?? null,
    ...(kick ? { kick } : {}),
    movement: actionMovement,
    endingPossessionTeamId: effective,
    possessionChanges,
    ending: last.ending,
    score,
  };
}
