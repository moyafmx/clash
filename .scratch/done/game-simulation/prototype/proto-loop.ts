import { type Event, type GameState, type Play, parseEvent, parseGameState } from '/home/fmoya/arco/castelo/build/clash/src/football-entities.ts';
import { calculateGameStats } from '/home/fmoya/arco/castelo/build/clash/src/game-stats.ts';
import { createRulebook, type RulebookResult } from '/home/fmoya/arco/castelo/build/clash/src/rulebook.ts';
import { caseGame, casePlayers, makePlayCase } from '/home/fmoya/arco/castelo/build/clash/test/support/play-cases.ts';

const home = caseGame.homeTeamId;
const away = caseGame.awayTeamId;
type Input = Parameters<ReturnType<typeof createRulebook>['adjudicatePlay']>[0];
type Values = Input['initialState'];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function forTeam(events: readonly Event[], team: string): Event[] {
  if (team === home) return [...events];
  const swapTeam = (v: string | null) => (v === home ? away : v === away ? home : v);
  const swapPlayer = (v: string | null) =>
    v?.startsWith('pl10') ? `pl11${v.slice(4)}` : v?.startsWith('pl11') ? `pl10${v.slice(4)}` : v;
  return events.map(e =>
    parseEvent({
      ...e,
      possessionTeamId: swapTeam(e.possessionTeamId),
      relatedPlayerTeamId: swapTeam(e.relatedPlayerTeamId),
      mainPlayerId: swapPlayer(e.mainPlayerId),
      relatedPlayerId: swapPlayer(e.relatedPlayerId),
    }),
  );
}
function withFirstTouch(events: readonly Event[]): Event[] {
  const [kick, ...rest] = events;
  const touch = { ...kick, eventId: 300, eventName: 'kickFirstTouch', eventDetails: 'landingZone', eventYards: null, relatedPlayerId: null, relatedPlayerTeamId: null };
  return [kick, touch as Event, ...rest].map((e, i, all) =>
    parseEvent({ ...e, eventOrder: i + 1, isPlayStart: i === 0, isPlayEnd: i === all.length - 1 }),
  );
}

export function simulate(seed: number) {
  const rand = mulberry32(seed);
  const rulebook = createRulebook({ game: caseGame, toss: () => (rand() < 0.5 ? 'home' : 'away'), overtimeToss: () => (rand() < 0.5 ? 'home' : 'away') });
  const plays: Play[] = [];
  const events: Event[] = [];
  const states: GameState[] = [];
  let next: Values = rulebook.openingSetup.initialState;
  let last: RulebookResult | undefined;
  let allowed: ReadonlySet<Play['playType']> = rulebook.openingSetup.allowedPlayTypes;
  const counts = { clockCalls: 0, runoffs: 0 };
  const pushState = (v: Values, playId: number) => states.push(parseGameState({ ...v, playId, gameStateSequence: playId }));
  const driveContext = () => {
    const lastDriveNumber = Math.max(0, ...plays.map(p => p.driveNumber ?? 0));
    const lp = plays.at(-1);
    return lp?.driveNumber != null && lp.playOrder != null && lp.possessionTeamId === next.possessionTeamId
      ? { lastDriveNumber, active: { possessionTeamId: lp.possessionTeamId, lastPlayOrder: lp.playOrder } }
      : { lastDriveNumber };
  };
  const overtimeHistory = () => {
    const ids = new Set(states.filter(s => s.period === 'OT').map(s => s.playId));
    return { plays: plays.filter(p => ids.has(p.playId)), events: events.filter(e => ids.has(e.playId)) };
  };
  const clock = (kind: 'warning' | 'periodEnd') => {
    counts.clockCalls++;
    const r = rulebook.adjudicateClock({ kind, state: next, lastUsedPlayId: plays.length, driveContext: driveContext(), nextPlaySetups: last?.nextPlaySetups, allowedPlayTypes: allowed, overtimeHistory: overtimeHistory() } as never);
    pushState(next, plays.length + 1);
    plays.push(...r.plays);
    events.push(...r.events);
    next = r.resultingState;
    allowed = r.allowedPlayTypes;
    last = r;
  };

  for (let guard = 0; guard < 600 && allowed.size > 0; guard++) {
    const setupFor = (t: Play['playType']) => last?.nextPlaySetups?.get(t);
    let type: Input['startingPlayType'];
    let evs: Event[];
    let seconds: number;
    let team = next.possessionTeamId;
    if (allowed.has('kickoff')) {
      next = setupFor('kickoff') ?? next;
      type = 'kickoff';
      team = next.possessionTeamId;
      evs = forTeam(withFirstTouch(makePlayCase('kickoff', ['kickoff', 'touchback']).events), team);
      seconds = 0;
    } else if (allowed.has('extraPoint')) {
      next = setupFor('extraPoint') ?? next;
      type = 'extraPoint';
      team = next.possessionTeamId;
      evs = forTeam(makePlayCase('extraPoint', ['snap', 'extraPointKick', 'extraPointGood']).events, team);
      seconds = 0;
    } else {
      type = 'rush';
      const ytg = next.yardsToGoal;
      const yards = Math.round(rand() * 14) - 2;
      seconds = Math.min(next.clockSecondsRemaining, 4 + Math.floor(rand() * 5));
      if (yards >= ytg) evs = forTeam(makePlayCase('rush', ['snap', 'run', 'touchdown'], { eventYards: { 1: ytg } }).events, team);
      else evs = forTeam(makePlayCase('rush', ['snap', 'run', 'tackleInbounds'], { eventYards: { 1: Math.max(yards, ytg - 99) } }).events, team);
    }
    const initialState = next;
    next = initialState;
    const r = rulebook.adjudicatePlay({ initialState, events: evs, lastUsedPlayId: plays.length, startingPlayType: type, elapsedClockSeconds: seconds, driveContext: driveContext(), overtimeHistory: overtimeHistory() } as Input);
    r.plays.forEach((p, off) => {
      const enf = p.playType === 'penalty' && off > 0 ? r.enforcementInitialState : undefined;
      pushState((p.playType === 'clock' ? r.clockInitialState : enf) ?? initialState, p.playId);
    });
    plays.push(...r.plays);
    events.push(...r.events);
    next = r.resultingState;
    allowed = r.allowedPlayTypes;
    last = r;
    if (r.regulationEnd === 'tied' || allowed.size === 0) break;
    // Between-Play time: the simulation's choice. Running Clock loses 25 to 40 seconds.
    if (next.clockRunStopStatus === 'running' && next.clockSecondsRemaining > 0) {
      const runoff = 25 + Math.floor(rand() * 16);
      const warnPeriod = next.period === 'Q2' || next.period === 'Q4' || next.period === 'OT';
      if (warnPeriod && next.clockSecondsRemaining >= 120 && next.clockSecondsRemaining - runoff <= 120) clock('warning');
      else if (runoff >= next.clockSecondsRemaining) clock('periodEnd');
      else {
        counts.runoffs++;
        next = { ...next, clockSecondsRemaining: next.clockSecondsRemaining - runoff };
      }
    }
  }
  if (events.at(-1)?.eventName === 'endOfGame') pushState(next, 999);
  const complete = events.at(-1)?.eventName === 'endOfGame';
  const lengths = { Q1: 900, Q2: 900, Q3: 900, Q4: 900, OT: 600 };
  let stats: ReturnType<typeof calculateGameStats> | undefined;
  if (complete)
    stats = calculateGameStats({
      game: caseGame, players: casePlayers, plays, events, states, periodSeconds: lengths, isComplete: true,
      kickoffReceivingTeamIds: new Map(plays.filter(p => p.playType === 'kickoff').map(p => [p.playId, p.possessionTeamId])),
    });
  return { complete, plays: plays.length, score: `${next.homeScore}-${next.awayScore}`, tied: last?.regulationEnd === 'tied', counts, teamRushYds: stats?.teams.map(t => (t as Record<string, unknown>).rushingYards) };
}

const results = [];
for (let seed = 1; seed <= 20; seed++) {
  try {
    results.push({ seed, ...simulate(seed) });
  } catch (err) {
    results.push({ seed, error: (err as Error).message });
  }
}
console.log(JSON.stringify(results, null, 0).replaceAll('},{', '},\n{'));
