import { readFileSync } from 'node:fs';
import type { PlayerId, PlayType, TeamId } from '../../src/football-entities.ts';
import { parseEvent, parseGame, parsePlay, parsePlayer, ratingKeys } from '../../src/football-entities.ts';

// Eleven roles per Team, so each Team can put 11 Players on Field.
const roles = {
  qb: 0,
  runner: 1,
  center: 2,
  kicker: 3,
  punter: 4,
  holder: 5,
  tackler: 6,
  snapper: 7,
  receiver: 8,
  end: 9,
  guard: 10,
};
export const caseGame = parseGame({
  leagueId: 'TEST',
  scheduledGameId: 'gm0001',
  gameId: 'gm0001',
  seasonId: 'TEST',
  week: 1,
  homeTeamId: 'CLE',
  awayTeamId: 'NE',
  periodSeconds: 900,
});
const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
const opposite = (team: TeamId) => (team === home ? away : home);
export const casePlayers = [home, away].flatMap(team =>
  Object.entries(roles).map(([role, offset]) => {
    const position =
      role === 'kicker' || role === 'punter'
        ? 'K'
        : role === 'center' || role === 'snapper' || role === 'guard'
          ? 'OL'
          : role === 'runner'
            ? 'RB'
            : role === 'receiver'
              ? 'WR'
              : role === 'end'
                ? 'TE'
                : 'QB';
    return parsePlayer({
      seasonId: 'TEST',
      playerId: `pl${(team === home ? 1000 : 1100) + offset}`,
      teamId: team,
      playerName: `${team} ${role}`,
      position,
      detailedPosition:
        role === 'punter'
          ? 'P'
          : role === 'center'
            ? 'C'
            : role === 'snapper'
              ? 'LS'
              : role === 'guard'
                ? 'LG'
                : position,
      playerUnit: ['kicker', 'punter', 'snapper'].includes(role) ? 'kicking' : 'offense',
      age: 25,
      baseRatings: Object.fromEntries(ratingKeys.map(key => [key, 50])),
    });
  }),
);
function id(role: keyof typeof roles, team = home): PlayerId {
  const player = casePlayers.find(p => p.playerName === `${team} ${role}`);
  if (!player) throw new Error('Missing test Player');
  return player.playerId;
}

/** Independent branch examples use the confirmed document, never the implementation's grammar. */
export function documentedBranches(type: PlayType): string[][] {
  const headings = {
    kickoff: 'Kickoff',
    rush: 'Rush',
    pass: 'Pass',
    punt: 'Punt',
    extraPoint: 'Extra Point',
    fieldGoal: 'Field Goal',
    twoPointConversion: 'Two Point Conversion',
    onsideKick: 'Onside Kick',
    interception: 'Interception',
    fumble: 'Fumble',
    clock: 'Clock',
    penalty: 'Penalty',
  };
  const section = readFileSync('docs/design/PLAY-TYPES.md', 'utf8')
    .split(`## ${headings[type]}\n`)[1]
    .split('\n## ')[0];
  const table = section.split('### Branch participants\n')[1];
  const macros: Record<string, string[]> = {
    P: ['snap → handoff → run', 'snap → run', 'snap → dropback → run'],
    C: ['snap → dropback → passComplete'],
    K: [type === 'twoPointConversion' ? 'snap → run' : 'snap → dropback → sack'],
    D: ['snap → dropback'],
    I: ['snap → dropback → interception → possessionChange → interceptionReturn'],
    H: ['snap → handoff → run'],
    R: ['snap → dropback → run'],
    S: ['snap → dropback → sack'],
    N: ['snap → punt → possessionChange → puntReturn'],
    F:
      type === 'onsideKick' ? ['onsideKick → onsideKickFailed → possessionChange → onsideKickReturn'] : ['C', 'K', 'D'],
  };
  function expand(tokens: string[]): string[][] {
    const [first, ...rest] = tokens;
    return macros[first] ? macros[first].flatMap(value => expand([...value.split(' → '), ...rest])) : [tokens];
  }
  return table
    .split('\n')
    .filter(line => line.startsWith('| `'))
    .flatMap(line => {
      const column = line.split('|')[1];
      return [...column.matchAll(/`([^`]+)`/g)].flatMap(match => expand(match[1].split(' → ')));
    });
}

export function makePlayCase(
  type: PlayType,
  sequence: readonly string[],
  options: {
    eventYards?: Readonly<Record<number, number | null>>;
    namedRecoveryTackles?: boolean;
    kickingRole?: 'kicker' | 'punter';
  } = {},
) {
  const originalType = type;
  if (type === 'interception') type = 'pass';
  else if (type === 'fumble' && sequence[0] !== 'fumble') type = sequence.includes('run') ? 'rush' : 'pass';
  let team = home;
  let carrier = sequence[0] === 'fumble' ? id('runner') : id('qb');
  let recoverer = carrier;
  let terminalRecovery = false;
  let net = 0;
  const qb = id('qb');
  const kicker = id(options.kickingRole ?? (type === 'punt' ? 'punter' : 'kicker'), type === 'kickoff' ? away : home);
  let main: PlayerId | null = ['punt', 'extraPoint', 'fieldGoal', 'onsideKick'].includes(type)
    ? kicker
    : type === 'kickoff'
      ? null
      : qb;
  let related: PlayerId | null = type === 'kickoff' ? kicker : null;
  const blocked = sequence.some(n => n.endsWith('Blocked'));
  const touchback = sequence.includes('touchback');
  // `playerOutbounds(T)` is a push out of bounds naming the defender who forced it.
  const events = sequence.map((annotated, index) => {
    const name = annotated.replace(/\([ABT]\)/, '');
    let m: PlayerId | null = null;
    let r: PlayerId | null = null;
    let gain: number | null = null;
    if (name === 'snap') {
      m = type === 'punt' ? kicker : id(['extraPoint', 'fieldGoal'].includes(type) ? 'holder' : 'qb');
      r = id('center');
    } else if (name === 'dropback') m = qb;
    else if (name === 'handoff') {
      carrier = id('runner');
      m = carrier;
      r = qb;
      main = carrier;
      related = qb;
    } else if (name === 'run') {
      m = carrier;
      gain = type === 'twoPointConversion' ? (sequence.includes('twoPointConversionGood') ? 2 : 1) : 8;
    } else if (name === 'kneel') {
      m = qb;
      gain = -1;
    } else if (name === 'passComplete') {
      m = qb;
      r = id('runner');
      carrier = r;
      main = qb;
      related = r;
      gain = type === 'twoPointConversion' ? (sequence.includes('twoPointConversionGood') ? 2 : 1) : 8;
    } else if (name === 'passIncomplete') {
      m = qb;
      r = id('runner');
      related = r;
      gain = 0;
    } else if (name === 'sack') {
      m = qb;
      r = id('tackler', away);
      related = r;
      gain = -7;
    } else if (name === 'interception') {
      m = qb;
      r = id('runner', away);
      recoverer = r;
      carrier = r;
      related = r;
      gain = type === 'twoPointConversion' ? 1 : touchback ? 60 : 15;
    } else if (name === 'kickoff' || name === 'onsideKick') {
      r = kicker;
      gain = name === 'kickoff' ? -65 : 12;
    } else if (name === 'punt' || name === 'fieldGoalKick' || name === 'extraPointKick') {
      m = kicker;
      gain = name === 'punt' ? (blocked ? -15 : touchback ? 60 : 45) : name === 'fieldGoalKick' && blocked ? -7 : null;
    } else if (name.endsWith('Blocked')) {
      m = kicker;
      r = id('tackler', away);
      related = r;
    } else if (name === 'fumble') {
      m = carrier;
      if (sequence[index - 1] === 'dropback') gain = -5;
    } else if (['fumbleRecovered', 'fumbleLost', 'onsideKickSuccessful', 'onsideKickFailed'].includes(name)) {
      const owner = annotated.endsWith('(A)')
        ? home
        : annotated.endsWith('(B)')
          ? away
          : name === 'fumbleRecovered'
            ? team
            : name === 'fumbleLost'
              ? opposite(team)
              : name.endsWith('Recovered') || name === 'onsideKickSuccessful'
                ? home
                : away;
      r = id('runner', owner);
      recoverer = r;
      carrier = r;
      terminalRecovery = !options.namedRecoveryTackles;
      if (name === 'fumbleRecovered') gain = 0;
      if (type === 'onsideKick') related = r;
    } else if (name === 'possessionChange') {
      const unrecovered =
        sequence[index - 1]?.replace(/\([AB]\)/, '') === 'fumble' ||
        sequence[index - 1]?.endsWith('Outbounds') ||
        sequence[index - 1]?.endsWith('Blocked');
      const noReturn = ['touchback', 'puntDowned', 'puntOutbounds'].includes(sequence[index + 1] ?? '');
      r = unrecovered || (type === 'punt' && !blocked && noReturn) ? null : recoverer;
      if (
        !blocked &&
        !noReturn &&
        ((type === 'punt' && sequence[index - 1] === 'punt') ||
          (type === 'fieldGoal' && sequence[index - 1] === 'fieldGoalMissed'))
      ) {
        recoverer = id('runner', away);
        carrier = recoverer;
        r = recoverer;
      }
    } else if (name.endsWith('Return')) {
      if (name === 'kickoffReturn') {
        carrier = id('runner');
        main = carrier;
      }
      m = carrier;
      gain = name === 'interceptionReturn' && touchback ? 0 : 20;
      terminalRecovery = false;
      if (type === 'punt' && !blocked) related = carrier;
    } else if (name === 'fairCatch') {
      m = id('runner', team);
      if (type === 'kickoff') main = m;
      if (type === 'punt') related = m;
    } else if (name === 'touchback') {
      if (type === 'kickoff' || type === 'punt') r = kicker;
      else if (sequence.includes('interceptionReturn') || sequence.some(n => n.startsWith('fumbleLost'))) m = carrier;
    } else if (name === 'puntOutbounds') r = kicker;
    else if (name === 'puntDowned') {
      r = id('tackler');
      related = r;
    } else if (name === 'tackleAssist') {
      m = carrier;
      r = id('qb', opposite(team));
    } else if (name === 'tackleInbounds' || annotated === 'playerOutbounds(T)') {
      if (!terminalRecovery) {
        m = carrier;
        r = id('tackler', opposite(team));
      }
    } else if (
      name === 'playerOutbounds' ||
      name === 'touchdown' ||
      name === 'safety' ||
      name === 'twoPointConversionGood'
    )
      m = carrier;
    else if (['extraPointGood', 'extraPointMissed', 'fieldGoalGood', 'fieldGoalMissed'].includes(name)) m = kicker;
    else if (name !== 'twoPointConversionFailed') throw new Error(`Unsupported test Event ${name}`);
    if (options.eventYards && index in options.eventYards) gain = options.eventYards[index];
    const event = parseEvent({
      leagueId: caseGame.leagueId,
      seasonId: caseGame.seasonId,
      eventDetails: null,
      isRecorded: true,
      gameId: caseGame.gameId,
      playId: 1,
      eventId: 100 - index * 2,
      eventOrder: index + 1,
      eventName: name,
      possessionTeamId: team,
      mainPlayerId: m,
      relatedPlayerId: r,
      relatedPlayerTeamId: r === null ? null : casePlayers.find(p => p.playerId === r)?.teamId,
      eventYards: gain,
      isPlayStart: index === 0,
      isPlayEnd: index === sequence.length - 1,
    });
    if (name !== 'passIncomplete') net += (team === home ? 1 : -1) * (gain ?? 0);
    if (name === 'possessionChange') team = opposite(team);
    return event;
  });
  if (touchback && ['rush', 'pass', 'interception', 'fumble'].includes(type)) net = 40;
  const firstTurnover =
    type === 'twoPointConversion'
      ? undefined
      : events.find(
          e =>
            e.eventName === 'interception' ||
            e.eventName === 'fumbleLost' ||
            (e.eventName === 'fumble' && events[e.eventOrder]?.eventName === 'possessionChange'),
        );
  const finalType =
    (type === 'rush' || type === 'pass' || originalType === 'fumble') && firstTurnover
      ? firstTurnover.eventName === 'interception'
        ? 'interception'
        : 'fumble'
      : type;
  if (finalType === 'interception' && firstTurnover) {
    main = firstTurnover.mainPlayerId;
    related = firstTurnover.relatedPlayerId;
  }
  if (finalType === 'fumble' && firstTurnover) {
    const loss = events
      .slice(0, firstTurnover.eventOrder)
      .reverse()
      .find(e => e.eventName === 'fumble');
    main = loss?.mainPlayerId ?? null;
    related = firstTurnover.eventName === 'fumbleLost' ? firstTurnover.relatedPlayerId : null;
  }
  const play = parsePlay({
    leagueId: caseGame.leagueId,
    seasonId: caseGame.seasonId,
    gameId: caseGame.gameId,
    playId: 1,
    playType: finalType,
    driveNumber: ['kickoff', 'onsideKick'].includes(type) ? null : 1,
    playOrder: ['kickoff', 'onsideKick'].includes(type) ? null : 1,
    possessionTeamId: home,
    mainPlayerId: main,
    relatedPlayerId: related,
    relatedPlayerTeamId: related === null ? null : casePlayers.find(p => p.playerId === related)?.teamId,
    yardGain: ['rush', 'pass', 'interception', 'fumble'].includes(finalType)
      ? net
      : type === 'fieldGoal' && sequence.includes('fieldGoalGood')
        ? 47
        : null,
    playDurationSeconds: 0,
    clockRunStopAfterPlay: 'stopped',
  });
  return {
    games: [caseGame],
    players: casePlayers,
    plays: [play],
    events,
    situations:
      touchback && ['rush', 'pass', 'interception', 'fumble'].includes(finalType)
        ? [{ gameId: caseGame.gameId, playId: play.playId, initialYardsToGoal: 60, endingYardsToGoal: 80 }]
        : [],
  };
}
