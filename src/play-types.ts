import type { ActionDetails, Event, Game, Play, Player, PlayerId, TeamId } from './model.ts';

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

/** Interprets recorded branches; it never rolls, selects Players, or adjudicates a Rulebook. */
export function checkPlayType({
  play,
  events,
  game,
  players,
  situation,
}: {
  play: Play;
  events: readonly Event[];
  game: Game;
  players: readonly Player[];
  situation?: PlaySituation;
}): PlayOutcome {
  let index = 0;
  let possession = play.possessionTeamId;
  let touchdownTeamId: TeamId | null = null;
  let net = 0;
  let summaryMain: PlayerId | null = null;
  let summaryRelated: PlayerId | null = null;
  let awardedTouchback = false;
  let goodFieldGoal = false;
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
    if (name === 'touchdown') touchdownTeamId = possession;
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
      awardedTouchback = true;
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
      awardedTouchback = true;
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

  if (play.playType === 'kickoff') {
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
      ending({ carrier: summaryMain });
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
        awardedTouchback = true;
      } else {
        const stop = ending({ carrier: interceptor });
        if (stop === 'tackleInbounds' && peek() === 'touchback') {
          distance(returned, 0);
          setup('touchback', interceptor, null);
          awardedTouchback = true;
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
        goodFieldGoal = true;
      } else setup('fieldGoalMissed', kicker, null);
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
    fail(`Unknown Play Type ${exhaustive}`);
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
  pair(play, summaryMain, summaryRelated);
  if (play.playType === 'rush' || play.playType === 'pass') {
    if (awardedTouchback) {
      if (!situation || situation.endingYardsToGoal === undefined) fail('Touchback requires awarded field position');
      net =
        situation.initialYardsToGoal -
        (possession === play.possessionTeamId ? situation.endingYardsToGoal : 100 - situation.endingYardsToGoal);
    }
    if (play.yardGain !== net) fail('Incorrect net Play Yard Gain');
  } else if (goodFieldGoal) {
    if (
      play.yardGain === null ||
      play.yardGain <= 0 ||
      (situation?.fieldGoalDistance !== undefined && play.yardGain !== situation.fieldGoalDistance)
    )
      fail('Good Field Goal requires NFL kick distance');
  } else if (play.yardGain !== null) fail('Play Yard Gain must be null');
  return { gameId: play.gameId, playId: play.playId, possessionTeamIdAfterEvents: possession, touchdownTeamId };
}
