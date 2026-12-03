import type { ActionDetails, Event, Game, Play, Player, PlayerId, TeamId } from './football-entities.ts';
import { foulTypes, isFoulType } from './penalties.ts';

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

type ActionPlayType = Exclude<Play['playType'], 'penalty' | 'interception'>;
type ActionPlay = Play & { playType: ActionPlayType };

/** Interprets recorded branches; it never rolls, selects Players, or adjudicates a Rulebook. */
function checkActionType({
  play,
  events,
  game,
  players,
  situation,
  allowOpenReturn = false,
}: {
  play: ActionPlay;
  events: readonly Event[];
  game: Game;
  players: readonly Player[];
  situation?: PlaySituation;
  allowOpenReturn?: boolean;
}): { summaryMain: PlayerId | null; summaryRelated: PlayerId | null } {
  let index = 0;
  let possession = play.possessionTeamId;
  let net = 0;
  let summaryMain: PlayerId | null = null;
  let summaryRelated: PlayerId | null = null;
  let fumbles = 0;
  let conversionGood = false;
  const other = (team: TeamId) => (team === game.homeTeamId ? game.awayTeamId : game.homeTeamId);
  function fail(message: string): never {
    throw new RangeError(`${play.gameId}:${play.playId} ${play.playType}: ${message}`);
  }
  function peek() {
    return events[index]?.eventName;
  }
  function take(name: string): Event {
    const e = events[index++];
    if (!e || e.eventName !== name) fail(`Expected ${name}`);
    if (e.possessionTeamId !== possession) fail(`${name} has incorrect pre-Event possession`);
    return e;
  }
  function participant(e: Event | undefined, field: 'main' | 'related', team = possession): PlayerId {
    if (!e) fail('Missing Event for required Player');
    const id = field === 'main' ? e.mainPlayerId : e.relatedPlayerId;
    if (id === null || !players.some(p => p.playerId === id && p.teamId === team))
      fail(`${e.eventName} requires ${field} Player on ${team}`);
    return id;
  }
  function pair(e: ActionDetails, main: PlayerId | null, related: PlayerId | null) {
    if (e.mainPlayerId !== main || e.relatedPlayerId !== related) fail('Incorrect Main/Related Player assignment');
  }
  function distance(e: Event, value: number | null) {
    if (e.eventYards !== value) fail(`${e.eventName} has incorrect Event Yards`);
  }
  function setup(name: string, main: PlayerId | null, related: PlayerId | null) {
    const e = take(name);
    pair(e, main, related);
    distance(e, null);
    return e;
  }
  function movement(name: string, main: PlayerId | null, related: PlayerId | null) {
    const e = take(name);
    pair(e, main, related);
    if (e.eventYards === null) fail(`${name} requires movement Event Yards`);
    net += (possession === play.possessionTeamId ? 1 : -1) * e.eventYards;
    return e;
  }
  function ending({ carrier, allowTouchdown = true }: { carrier: PlayerId; allowTouchdown?: boolean }) {
    if (allowOpenReturn && index === events.length) return 'continuation';
    const assist = peek() === 'tackleAssist' ? take('tackleAssist') : null;
    const name = peek();
    if (!['tackleInbounds', 'tackleOutbounds', 'playerOutbounds', 'touchdown'].some(n => n === name))
      fail('Expected an action ending');
    if (!allowTouchdown && name === 'touchdown') fail('Conversion cannot record touchdown');
    const e = take(name ?? '');
    const tackler =
      name === 'tackleInbounds' || name === 'tackleOutbounds' ? participant(e, 'related', other(possession)) : null;
    pair(e, carrier, tackler);
    if (assist) {
      if (tackler === null) fail('Assist requires a named tackle');
      const assistant = participant(assist, 'related', other(possession));
      if (assistant === tackler) fail('Assisting tackler must be distinct');
      pair(assist, carrier, assistant);
      distance(assist, null);
    }
    distance(e, null);
    return name;
  }

  function position(id: PlayerId, detail: string) {
    if (!players.some(p => p.playerId === id && p.detailedPosition === detail)) fail(`Expected ${detail} Player`);
  }
  function change(recoverer: PlayerId | null) {
    setup('possessionChange', null, recoverer);
    possession = other(possession);
  }
  function recoverFumble({ carrier, mode }: { carrier: PlayerId; mode: 'original' | 'return' | 'conversion' }) {
    if (++fumbles > 2) fail('At most two fumbles are allowed');
    const loss = take('fumble');
    const forcer = loss.relatedPlayerId === null ? null : participant(loss, 'related', other(possession));
    pair(loss, carrier, forcer);
    if (events[index - 2]?.eventName === 'dropback') {
      if (loss.eventYards === null || loss.eventYards < -10 || loss.eventYards > -2)
        fail('Direct dropback fumble requires a loss of two through ten yards');
      net += (possession === play.possessionTeamId ? 1 : -1) * loss.eventYards;
    } else distance(loss, null);
    if (peek() === 'possessionChange' && mode === 'original') {
      change(null);
      setup('touchback', null, null);
      return;
    }
    const name = peek();
    if (name !== 'fumbleRecovered' && name !== 'fumbleLost') fail('Expected fumble recovery');
    const recovery = take(name);
    const recoveringTeam = name === 'fumbleRecovered' ? possession : other(possession);
    const recoverer = participant(recovery, 'related', recoveringTeam);
    pair(recovery, null, recoverer);
    if (name === 'fumbleRecovered') {
      if (recovery.eventYards === null) fail('Own recovery requires signed Event Yards');
      net += (possession === play.possessionTeamId ? 1 : -1) * recovery.eventYards;
      const scoring = peek() === (mode === 'conversion' ? 'twoPointConversionGood' : 'touchdown');
      if (recovery.eventYards < 0 && scoring) fail('Backward recovery movement cannot score directly');
      if (situation) {
        const remaining =
          possession === play.possessionTeamId
            ? situation.initialYardsToGoal - net
            : 100 - situation.initialYardsToGoal + net;
        if (remaining <= 0 ? remaining !== 0 || !scoring : scoring)
          fail('Recovery movement must end at the goal line exactly when scoring');
        if (remaining >= 100) fail('Own-recovery safeties are excluded');
      }
      if (peek() === 'fumble') {
        recoverFumble({ carrier: recoverer, mode: mode === 'conversion' ? 'conversion' : 'return' });
      } else if (mode === 'conversion' && peek() === 'twoPointConversionGood') {
        setup('twoPointConversionGood', recoverer, null);
        conversionGood = true;
      } else if (recovery.eventYards === 0 && peek() === 'tackleInbounds' && events[index]?.mainPlayerId === null) {
        setup('tackleInbounds', null, null);
      } else ending({ carrier: recoverer, allowTouchdown: mode !== 'conversion' });
      return;
    }
    distance(recovery, null);
    if (recoveringTeam !== possession && mode !== 'conversion') change(recoverer);
    if (peek() === 'touchback' && mode === 'original' && name === 'fumbleLost') {
      setup('touchback', recoverer, null);
      return;
    }
    if (mode !== 'original' || possession === play.possessionTeamId) {
      setup('tackleInbounds', null, null);
      return;
    }
    movement('fumbleReturn', recoverer, null);
    if (peek() === 'fumble') recoverFumble({ carrier: recoverer, mode: 'return' });
    else ending({ carrier: recoverer });
  }
  function finishMovement({ carrier, requiresInbounds = false }: { carrier: PlayerId; requiresInbounds?: boolean }) {
    if (peek() === 'fumble') {
      recoverFumble({ carrier: carrier, mode: 'original' });
      return;
    }
    const stopped = ending({ carrier: carrier });
    if (requiresInbounds && stopped !== 'tackleInbounds') fail('Sack requires inbounds tackle');
    if (stopped === 'tackleInbounds' && peek() === 'safety') setup('safety', carrier, null);
  }
  function snap() {
    const e = events[index];
    if (!e) fail('Missing Snap');
    const qb = participant(e, 'main');
    const center = participant(e, 'related');
    position(qb, 'QB');
    position(center, 'C');
    setup('snap', qb, center);
    return qb;
  }

  function completion(qb: PlayerId) {
    const receiver = participant(events[index], 'related');
    movement('passComplete', qb, receiver);
    summaryRelated = receiver;
    return receiver;
  }
  function incompletion(qb: PlayerId) {
    const e = events[index];
    summaryRelated = e.relatedPlayerId === null ? null : participant(e, 'related');
    pair(take('passIncomplete'), qb, summaryRelated);
  }
  function sack(qb: PlayerId) {
    const sacker = participant(events[index], 'related', other(possession));
    summaryRelated = sacker;
    const e = movement('sack', qb, sacker);
    if (e.eventYards !== null && e.eventYards > 0) fail('Sack cannot gain yards');
  }
  function specialist(id: PlayerId) {
    if (!players.some(p => p.playerId === id && (p.detailedPosition === 'K' || p.detailedPosition === 'P')))
      fail('Expected K or P specialist');
  }
  function kickSnap(kind: 'punt' | 'placeKick') {
    const e = events[index];
    const kick = events[index + 1];
    if (!e || !kick) fail('Missing kick opening');
    const receiver = participant(e, 'main');
    const snapper = participant(e, 'related');
    if (!players.some(player => player.playerId === snapper && player.position === 'OL')) fail('Expected OL Player');
    const kicker = participant(kick, 'main');
    specialist(kicker);
    if (kind === 'punt' && receiver !== kicker) fail('Punter must receive the Snap');
    setup('snap', receiver, snapper);
    summaryMain = kicker;
    return kicker;
  }
  function blockedKick(kind: 'punt' | 'fieldGoal', kicker: PlayerId) {
    const block = events[index];
    if (!block) fail('Missing block');
    const blocker = participant(block, 'related', other(possession));
    summaryRelated = blocker;
    setup(`${kind}Blocked`, kicker, blocker);
    if (peek() === `${kind}Outbounds`) {
      setup(`${kind}Outbounds`, null, kicker);
      change(null);
      return;
    }
    const name = peek();
    if (name !== `${kind}Recovered` && name !== `${kind}Lost`) fail('Expected kick recovery or out of bounds');
    const recovery = take(name);
    const kept = name === `${kind}Recovered`;
    const recoverer = participant(recovery, 'related', kept ? possession : other(possession));
    pair(recovery, null, recoverer);
    distance(recovery, null);
    if (kept) {
      setup('tackleInbounds', null, null);
      if (kind === 'punt' && peek() === 'safety') setup('safety', recoverer, null);
    } else {
      change(recoverer);
      movement(`${kind}Return`, recoverer, null);
      if (peek() === 'fumble') recoverFumble({ carrier: recoverer, mode: 'return' });
      else ending({ carrier: recoverer });
    }
  }

  if (play.playType === 'fumble') {
    if (events[0]?.eventName !== 'fumble') fail('Continuation Fumble must start with fumble');
    const carrier = participant(events[0], 'main');
    recoverFumble({ carrier, mode: 'original' });
  } else if (play.playType === 'kickoff') {
    const kick = events[index];
    if (!kick) fail('Missing kickoff');
    const kicker = participant(kick, 'related', other(possession));
    specialist(kicker);
    movement('kickoff', null, kicker);
    summaryRelated = kicker;
    if (peek() === 'touchback') setup('touchback', null, kicker);
    else if (peek() === 'fairCatch') {
      const catchEvent = events[index];
      summaryMain = participant(catchEvent, 'main');
      setup('fairCatch', summaryMain, null);
    } else {
      const returned = events[index];
      if (!returned) fail('Missing kickoff outcome');
      summaryMain = participant(returned, 'main');
      movement('kickoffReturn', summaryMain, null);
      if (peek() === 'fumble') recoverFumble({ carrier: summaryMain, mode: 'return' });
      else ending({ carrier: summaryMain });
    }
  } else if (play.playType === 'rush') {
    const qb = snap();
    summaryMain = qb;
    if (peek() === 'kneel') {
      const kneel = movement('kneel', qb, null);
      if (kneel.eventYards !== -1 && kneel.eventYards !== -2) fail('Kneel must lose one or two yards');
      if (situation && situation.initialYardsToGoal - kneel.eventYards >= 100)
        fail('Kneel cannot reach the offense own goal line');
    } else {
      if (peek() === 'dropback') setup('dropback', qb, null);
      else if (peek() === 'handoff') {
        summaryMain = participant(events[index], 'main');
        setup('handoff', summaryMain, qb);
        summaryRelated = qb;
      }
      movement('run', summaryMain, null);
      finishMovement({ carrier: summaryMain });
    }
  } else if (play.playType === 'pass') {
    const qb = snap();
    setup('dropback', qb, null);
    summaryMain = qb;
    if (peek() === 'passComplete') {
      const receiver = completion(qb);
      finishMovement({ carrier: receiver });
    } else if (peek() === 'passIncomplete') {
      incompletion(qb);
    } else if (peek() === 'sack') {
      sack(qb);
      finishMovement({ carrier: qb, requiresInbounds: true });
    } else if (peek() === 'interception') {
      const interceptor = participant(events[index], 'related', other(possession));
      summaryRelated = interceptor;
      movement('interception', qb, interceptor);
      change(interceptor);
      const returned = movement('interceptionReturn', interceptor, null);
      if (peek() === 'fumble') recoverFumble({ carrier: interceptor, mode: 'return' });
      else if (peek() === 'touchback') {
        distance(returned, 0);
        setup('touchback', interceptor, null);
      } else {
        const stop = ending({ carrier: interceptor });
        if (stop === 'tackleInbounds' && peek() === 'touchback') {
          distance(returned, 0);
          setup('touchback', interceptor, null);
        }
      }
    } else if (peek() === 'fumble') recoverFumble({ carrier: qb, mode: 'original' });
    else fail('Expected a Pass outcome');
  } else if (play.playType === 'punt') {
    const kicker = kickSnap('punt');
    movement('punt', kicker, null);
    if (peek() === 'puntBlocked') blockedKick('punt', kicker);
    else {
      const outcome = events[index + 1]?.eventName;
      if (outcome === 'touchback' || outcome === 'puntOutbounds') {
        change(null);
        setup(outcome, null, kicker);
      } else if (outcome === 'puntDowned') {
        change(null);
        const downer = participant(events[index], 'related', play.possessionTeamId);
        setup('puntDowned', null, downer);
        summaryRelated = downer;
      } else {
        const receiver = participant(events[index], 'related', other(possession));
        change(receiver);
        summaryRelated = receiver;
        if (peek() === 'fairCatch') setup('fairCatch', receiver, null);
        else {
          movement('puntReturn', receiver, null);
          if (peek() === 'fumble') recoverFumble({ carrier: receiver, mode: 'return' });
          else ending({ carrier: receiver });
        }
      }
    }
  } else if (play.playType === 'extraPoint') {
    const kicker = kickSnap('placeKick');
    setup('extraPointKick', kicker, null);
    if (peek() === 'extraPointGood' || peek() === 'extraPointMissed') setup(peek() ?? '', kicker, null);
    else {
      const blocker = participant(events[index], 'related', other(possession));
      setup('extraPointBlocked', kicker, blocker);
      summaryRelated = blocker;
    }
  } else if (play.playType === 'fieldGoal') {
    const kicker = kickSnap('placeKick');
    if (events[index + 1]?.eventName === 'fieldGoalBlocked') {
      movement('fieldGoalKick', kicker, null);
      blockedKick('fieldGoal', kicker);
    } else {
      setup('fieldGoalKick', kicker, null);
      if (peek() === 'fieldGoalGood') {
        setup('fieldGoalGood', kicker, null);
      } else {
        setup('fieldGoalMissed', kicker, null);
        if (peek() === 'possessionChange') {
          const recoverer = participant(events[index], 'related', other(possession));
          change(recoverer);
          movement('fieldGoalReturn', recoverer, null);
          if (peek() === 'fumble') recoverFumble({ carrier: recoverer, mode: 'return' });
          else ending({ carrier: recoverer });
        }
      }
    }
  } else if (play.playType === 'twoPointConversion') {
    const qb = snap();
    summaryMain = qb;
    let carrier = qb;
    let failed = false;
    let canScore = true;
    if (peek() === 'dropback') {
      setup('dropback', qb, null);
      if (peek() === 'passIncomplete') {
        incompletion(qb);
        failed = true;
      } else if (peek() === 'interception') {
        summaryRelated = participant(events[index], 'related', other(possession));
        movement('interception', qb, summaryRelated);
        failed = true;
      } else if (peek() === 'passComplete') {
        carrier = completion(qb);
      } else if (peek() === 'sack') {
        sack(qb);
        canScore = false;
      } else if (peek() === 'fumble') {
        recoverFumble({ carrier: qb, mode: 'conversion' });
        failed = true;
      } else movement('run', qb, null);
    } else {
      if (peek() === 'handoff') {
        carrier = participant(events[index], 'main');
        summaryMain = carrier;
        summaryRelated = qb;
        setup('handoff', carrier, qb);
      }
      movement('run', carrier, null);
    }
    if (!failed) {
      if (canScore && peek() === 'twoPointConversionGood') setup('twoPointConversionGood', carrier, null);
      else {
        if (peek() === 'fumble') recoverFumble({ carrier: carrier, mode: 'conversion' });
        else {
          const stopped = ending({ carrier: carrier, allowTouchdown: false });
          if (!canScore && stopped !== 'tackleInbounds') fail('Sack requires inbounds tackle');
        }
        failed = true;
      }
    }
    if (failed && !conversionGood) setup('twoPointConversionFailed', null, null);
  } else if (play.playType === 'onsideKick') {
    const kick = events[index];
    if (!kick) fail('Missing onside kick');
    const kicker = participant(kick, 'related');
    specialist(kicker);
    movement('onsideKick', null, kicker);
    summaryMain = kicker;
    const kept = peek() === 'onsideKickSuccessful';
    const outcome = take(kept ? 'onsideKickSuccessful' : 'onsideKickFailed');
    const recoverer = participant(outcome, 'related', kept ? possession : other(possession));
    pair(outcome, null, recoverer);
    distance(outcome, null);
    summaryRelated = recoverer === kicker ? null : recoverer;
    if (kept) setup('tackleInbounds', null, null);
    else {
      change(recoverer);
      movement('onsideKickReturn', recoverer, null);
      ending({ carrier: recoverer });
    }
  } else {
    const exhaustive: never = play.playType;
    fail(`Unknown action Play Type ${exhaustive}`);
  }
  if (situation) {
    for (const e of events) {
      if (e.eventName === 'interception' && e.eventYards !== null && e.eventYards > situation.initialYardsToGoal)
        fail('Interception distance cannot exceed the goal line');
      if (
        play.playType === 'punt' &&
        e.eventName === 'punt' &&
        events.some(item => item.eventName === 'touchback') &&
        e.eventYards !== situation.initialYardsToGoal
      )
        fail('Punt touchback distance must end at the goal line');
    }
  }
  if (index !== events.length) fail('Unexpected trailing Event');
  return { summaryMain, summaryRelated };
}

const penaltyNames = new Set(['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset']);

function hasAttachedEnforcement({
  action,
  actionEvents,
  enforcement,
  enforcementEvents,
}: {
  action?: Play;
  actionEvents: readonly Event[];
  enforcement?: Play;
  enforcementEvents: readonly Event[];
}): boolean {
  if (
    !action ||
    !enforcement ||
    action.playType === 'penalty' ||
    enforcement.playType !== 'penalty' ||
    enforcement.gameId !== action.gameId ||
    enforcement.playId !== action.playId + 1 ||
    enforcementEvents.length === 0 ||
    enforcementEvents.some(e => !penaltyNames.has(e.eventName))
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

/** Validate one action and its optional following enforcement as one supported foul group. */
export function checkPenaltyGroups({ plays, events }: { plays: readonly Play[]; events: readonly Event[] }): void {
  const ordered = [...plays].sort((a, b) => a.gameId.localeCompare(b.gameId) || a.playId - b.playId);
  const consumed = new Set<Play>();
  for (const [index, play] of ordered.entries()) {
    if (consumed.has(play)) continue;
    const own = events
      .filter(e => e.gameId === play.gameId && e.playId === play.playId)
      .sort((a, b) => a.eventOrder - b.eventOrder);
    const next = ordered[index + 1];
    const nextEvents =
      next?.gameId === play.gameId && next.playId === play.playId + 1
        ? events
            .filter(e => e.gameId === next.gameId && e.playId === next.playId)
            .sort((a, b) => a.eventOrder - b.eventOrder)
        : [];
    const attached = hasAttachedEnforcement({
      action: play,
      actionEvents: own,
      enforcement: next,
      enforcementEvents: nextEvents,
    });
    const following = attached ? nextEvents : [];
    if (attached) consumed.add(next);
    const group = [...own, ...following];
    const flags = group.filter(e => e.eventName === 'flag');
    const outcomes = group.filter(e => penaltyNames.has(e.eventName) && e.eventName !== 'flag');
    if (flags.length > 2) throw new RangeError('At most two flags are allowed across action and enforcement');
    const sequence = outcomes.map(e => e.eventName).join(',');
    const valid =
      flags.length === 0
        ? sequence === '' || sequence === 'penaltiesOffset'
        : flags.length === 1
          ? sequence === 'penaltyAccepted' || sequence === 'penaltyDeclined'
          : ['penaltyDeclined,penaltyDeclined', 'penaltyDeclined,penaltyAccepted', 'penaltiesOffset'].includes(
              sequence,
            );
    if (!valid) throw new RangeError('Invalid penalty outcome combination or order');
    const accepts = group.filter(e => e.eventName === 'penaltyAccepted');
    for (const accepted of accepts) {
      if (accepted.eventDetails === 'tackOn' && group.some(e => !e.isRecorded))
        throw new RangeError('Tack-on enforcement preserves action Events');
      if (
        accepted.eventYards !== null &&
        accepted.eventYards !== 0 &&
        flags.length &&
        !flags.some(flag => {
          const side = isFoulType(flag.eventDetails) ? foulTypes[flag.eventDetails] : undefined;
          const team =
            flag.mainPlayerId !== null
              ? flag.possessionTeamId
              : flag.relatedPlayerId !== null
                ? flag.relatedPlayerTeamId
                : side === 'offense'
                  ? flag.possessionTeamId
                  : undefined;
          const foulerHasBall =
            team === undefined
              ? flag.possessionTeamId !== accepted.possessionTeamId
              : team === accepted.possessionTeamId;
          return foulerHasBall ? (accepted.eventYards ?? 0) < 0 : (accepted.eventYards ?? 0) > 0;
        })
      )
        throw new RangeError('Enforcement yard direction disagrees with fouling Team');
    }
    for (const e of group) {
      if (penaltyNames.has(e.eventName) && !e.isRecorded)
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
  previousPlay?: Play;
  previousEvents?: readonly Event[];
  followingPlay?: Play;
  followingEvents?: readonly Event[];
}): PlayOutcome {
  const actions = events.filter(e => !penaltyNames.has(e.eventName));
  const other = (team: TeamId) => (team === game.homeTeamId ? game.awayTeamId : game.homeTeamId);
  const fail = (message: string): never => {
    throw new RangeError(`${play.gameId}:${play.playId} ${play.playType}: ${message}`);
  };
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
  const conversion = play.playType === 'twoPointConversion';
  const effective = actions.filter(e => e.isRecorded);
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
    if (e.isRecorded && e.eventName === 'touchdown') touchdownTeamId = possession;
  }
  if (
    hasFollowingFumble &&
    (followingPlay?.possessionTeamId !== possession || !returnMovement(actions.at(-1)?.eventName))
  )
    fail('Continuation Fumble must follow return movement by its Possession Team');
  const inferred =
    actions[0]?.eventName === 'fumble'
      ? 'fumble'
      : actions[0]?.eventName === 'kickoff'
        ? 'kickoff'
        : actions[0]?.eventName === 'onsideKick'
          ? 'onsideKick'
          : actions.some(e => e.eventName === 'punt')
            ? 'punt'
            : actions.some(e => e.eventName === 'fieldGoalKick')
              ? 'fieldGoal'
              : actions.some(e => e.eventName === 'extraPointKick')
                ? 'extraPoint'
                : actions.some(e => ['passComplete', 'passIncomplete', 'sack', 'interception'].includes(e.eventName)) ||
                    (actions[1]?.eventName === 'dropback' && actions[2]?.eventName === 'fumble')
                  ? 'pass'
                  : 'rush';
  let historical: ReturnType<typeof checkActionType> | undefined;
  if (actions.length)
    historical = checkActionType({
      play: { ...play, playType: conversion ? 'twoPointConversion' : inferred },
      events: actions,
      game,
      players,
      situation: actions.some(e => !e.isRecorded) ? undefined : situation,
      allowOpenReturn: openReturn,
    });
  const gains = new Set([
    'run',
    'kneel',
    'passComplete',
    'sack',
    'interception',
    'interceptionReturn',
    'fumbleReturn',
    'fumbleRecovered',
  ]);
  let net = effective.reduce(
    (sum, e) =>
      sum +
      (gains.has(e.eventName) || (e.eventName === 'fumble' && e.eventYards !== null)
        ? (e.possessionTeamId === play.possessionTeamId ? 1 : -1) * (e.eventYards ?? 0)
        : 0),
    0,
  );
  if (
    effective.some(e => e.eventName === 'touchback') &&
    ['rush', 'pass', 'interception', 'fumble'].includes(play.playType)
  ) {
    if (!situation || situation.endingYardsToGoal === undefined)
      return fail('Touchback requires awarded field position');
    net =
      situation.initialYardsToGoal -
      (possession === play.possessionTeamId ? situation.endingYardsToGoal : 100 - situation.endingYardsToGoal);
  }
  const finalOutcome = [...events].reverse().find(e => penaltyNames.has(e.eventName) && e.eventName !== 'flag');
  if (finalOutcome && finalOutcome !== events.at(-1)) fail('Final penalty outcome must end its containing Play');
  const accepted = events.find(e => e.eventName === 'penaltyAccepted');
  const offset = events.some(e => e.eventName === 'penaltiesOffset');
  const flags = [
    ...(hasAttachedEnforcement({
      action: previousPlay,
      actionEvents: previousEvents,
      enforcement: play,
      enforcementEvents: events,
    })
      ? previousEvents.filter(e => e.eventName === 'flag')
      : []),
    ...events.filter(e => e.eventName === 'flag'),
  ];
  if (play.playType === 'penalty') {
    if (!accepted && !offset) fail('Penalty Play requires accepted or offsetting outcome');
    if (actions.length && effective.some(e => e.eventName === 'possessionChange'))
      fail('Effective turnover must be split from Penalty Play');
    if (play.yardGain !== (offset ? 0 : accepted?.eventYards))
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
    const turnoverIndex = effective.findIndex(
      e =>
        e.eventName === 'interception' ||
        e.eventName === 'fumbleLost' ||
        (e.eventName === 'fumble' && effective[effective.indexOf(e) + 1]?.eventName === 'possessionChange'),
    );
    const turnover = effective[turnoverIndex];
    const reclassified = !conversion && (inferred === 'rush' || inferred === 'pass' || inferred === 'fumble');
    const expectedType =
      reclassified && turnover
        ? turnover.eventName === 'interception'
          ? 'interception'
          : 'fumble'
        : conversion
          ? 'twoPointConversion'
          : inferred;
    if (play.playType !== expectedType) fail(`Recorded Play Type must be ${expectedType}`);
    const priorChange = effective.findIndex(e => e.eventName === 'possessionChange');
    const laterLoss = effective.findIndex((e, i) => i > priorChange && e.eventName === 'fumbleLost');
    if (
      !conversion &&
      ((priorChange >= 0 && laterLoss > priorChange) ||
        (['kickoff', 'punt', 'fieldGoal', 'onsideKick'].includes(inferred) &&
          effective.some(e => e.eventName === 'fumbleLost')))
    )
      fail('Lost fumble during return requires a separate Fumble Play');
    let main = historical?.summaryMain ?? null;
    let related = historical?.summaryRelated ?? null;
    if (play.playType === 'interception') {
      main = turnover?.mainPlayerId ?? null;
      related = turnover?.relatedPlayerId ?? null;
    } else if (play.playType === 'fumble') {
      const fumble = effective
        .slice(0, turnoverIndex + 1)
        .reverse()
        .find(e => e.eventName === 'fumble');
      main = fumble?.mainPlayerId ?? null;
      related = turnover?.eventName === 'fumbleLost' ? turnover.relatedPlayerId : null;
      if (
        actions[0]?.eventName === 'fumble' &&
        (!previousPlay || !isContinuationFumble({ play, events, previousPlay, previousEvents }))
      )
        fail('Continuation Fumble requires a preceding return Play');
    }
    if (play.mainPlayerId !== main || play.relatedPlayerId !== related)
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
    .find(e => !penaltyNames.has(e.eventName));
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
