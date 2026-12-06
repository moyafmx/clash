// biome-ignore-all lint/style/noNonNullAssertion: lookups into legacy data that must succeed; a miss is a translator bug
import type { ClockEventName } from '../../src/event-interpretation.ts';
import type { TeamId } from '../../src/football-entities.ts';

// Translate one full legacy game (result.playByPlay) into new-model Play/Event/Game State rows.
// Collects: per-play status, fidelity losses (legacy facts the new model cannot hold), and non-play legacy events.
// Legacy JSON and the translated rows are untyped data; the Clash row parsers check the rows.
// biome-ignore lint/suspicious/noExplicitAny: untyped legacy JSON
export type LegacyRow = Record<string, any>;
type L = LegacyRow;

export interface Loss {
  kind: string;
  detail: string;
}
export interface PlayReport {
  playId: number | null;
  lines: string;
  status: 'exact' | 'loss' | 'approximated' | 'untranslatable' | 'penalty';
  playType?: string;
  branch?: string;
  losses: Loss[];
  notes: string[];
  untranslatable?: string;
  playIds?: number[];
  branches?: string[];
  penalty?: unknown;
  _awardedYtg?: number;
}
export interface GameResult {
  game: L;
  plays: L[];
  events: L[];
  states: L[];
  reports: PlayReport[];
  nonPlay: { type: string; count: number; examples: string[] }[];
  kickoffReceiving: Map<number, TeamId>;
}

const ACTIONS = [
  'kickoff',
  'onsideKick',
  'punt',
  'dropback',
  'handoff',
  'run',
  'kneel',
  'extraPointAttempt',
  'fieldGoalAttempt',
  'twoPointConversion',
];
const PENALTY = ['flag', 'penalty', 'penaltyCount', 'removeLastScore'];
// Rows that carry play actions, handled inside the play translation
const PLAY_ROWS = new Set([
  'kickoff',
  'kickoffReturn',
  'onsideKick',
  'onsideKickRecovery',
  'punt',
  'puntReturn',
  'dropback',
  'handoff',
  'run',
  'kneel',
  'passComplete',
  'passIncomplete',
  'sack',
  'interception',
  'interceptionReturn',
  'fumble',
  'fumbleRecovery',
  'extraPointAttempt',
  'extraPoint',
  'fieldGoalAttempt',
  'fieldGoal',
  'twoPointConversion',
  'twoPointConversionFailed',
  'stat',
  'clock',
]);
const PEN = new Set(['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset']);
const MOVE = new Set([
  'run',
  'kneel',
  'passComplete',
  'sack',
  'interception',
  'interceptionReturn',
  'fumbleReturn',
  'fumbleRecovered',
  'kickoff',
  'kickoffReturn',
  'punt',
  'puntReturn',
  'onsideKick',
  'onsideKickReturn',
  'fumble',
]);
// Legacy penaltyName → Foul Name (catalogue in .scratch/penalties/penalty-catalogue.md)
const FOULS: Record<string, string> = {
  Holding: 'holding',
  'False start': 'falseStart',
  'Pass interference': 'passInterference',
  'Unnecessary roughness': 'unnecessaryRoughness',
  'Illegal block in the back': 'illegalBlockInTheBack',
  'Neutral zone infraction': 'neutralZoneInfraction',
  Offsides: 'offsides',
  'Delay of game': 'delayOfGame',
  'Roughing the passer': 'roughingThePasser',
  'Illegal use of hands': 'illegalUseOfHands',
  'Face mask': 'faceMask',
  'Illegal formation': 'illegalFormation',
  'Too many men on the field': 'tooManyMenOnField',
  'Unsportsmanlike conduct': 'unsportsmanlikeConduct',
  Encroachment: 'neutralZoneInfraction',
  'Illegal shift': 'illegalMotion',
  'Illegal contact': 'illegalContact',
  Taunting: 'unsportsmanlikeConduct',
  'Ineligible receiver downfield': 'ineligibleReceiverDownfield',
  'Lowering the head to initiate contact': 'unnecessaryRoughness',
  'Horse collar tackle': 'unnecessaryRoughness',
  'Illegal motion': 'illegalMotion',
  'Chop block': 'illegalBlock',
  Tripping: 'unnecessaryRoughness',
  'Ineligible man downfield': 'ineligibleKickingPlayerDownfield',
  'Illegal blindside block': 'illegalBlock',
  'Illegal low block': 'illegalBlock',
  Clipping: 'illegalBlock',
  'Illegal Substitution': 'illegalSubstitution',
  'Illegal touching': 'illegalTouching',
  'Illegal crackback block': 'illegalBlock',
};
const TEAM_FOULS = new Set([
  'offensiveDelayOfGame',
  'defensiveDelayOfGame',
  'offensiveTooManyMenOnField',
  'defensiveTooManyMenOnField',
  'offensiveIllegalFormation',
]);
// Setup markers whose information the new model keeps elsewhere (Play Type, Rulebook) — not losses, not missing events
const CLOCK_ROWS = new Set(['timeout', 'timeouts', 'twoMinuteWarning', 'quarter', 'overtime', 'gameOver']);
const REDUNDANT = new Set(['puntTeam', 'goingForItOn4th', 'turnoverOnDowns']);

export function translateGame(file: string, legacy: L, players: L[], games: L[], week = 1): GameResult {
  const pbp: L[] = legacy.result.playByPlay;
  const byId = new Map(players.map(p => [p.player_id as string, p]));
  const fromPid = (pid: number) => {
    const p = byId.get(`pl${pid + 1000}`);
    if (!p) throw new Error(`${file}: pid ${pid} unresolved`);
    return p.player_id as string;
  };
  const teamOf = (id: string | null) => (id ? (byId.get(id)!.team_id as string) : null);
  const tTeam: Record<number, string> = {};
  for (const r of pbp) if (r.type === 'stat' && r.pid !== undefined) tTeam[r.t] ??= teamOf(fromPid(r.pid))!;
  const game = games.find(
    g => g.week === week && [g.home_team_id, g.away_team_id].sort().join() === [tTeam[0], tTeam[1]].sort().join(),
  )!;
  const other = (t: string) => (t === game.home_team_id ? game.away_team_id : game.home_team_id);
  // Each Team's leading tackler in this Game (most legacy tackle stats, then lowest Player ID). Clash requires a named
  // tackler on an in-bounds tackle, so it is assigned when the legacy Clock proves one happened but no stat names it.
  const leadingTackler = new Map<string, string>();
  {
    const counts = new Map<string, number>();
    for (const r of pbp)
      if (r.type === 'stat' && (r.s === 'defTckSolo' || r.s === 'defTckAst') && r.amt > 0) {
        const id = fromPid(r.pid);
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    for (const [id] of ranked) {
      const team = teamOf(id);
      if (team && !leadingTackler.has(team)) leadingTackler.set(team, id);
    }
  }
  const idx = (team: string) => (tTeam[0] === team ? 0 : 1);
  const gameTeams = [tTeam[0], tTeam[1]];
  const byName = (n: string, team?: string) => {
    const m = players.filter(p => p.player_name === n && (team ? p.team_id === team : gameTeams.includes(p.team_id)));
    if (m.length !== 1) throw new Error(`${file}: name ${n} matched ${m.length}`);
    return m[0].player_id as string;
  };
  const nm = (id: string) => byId.get(id)!.player_name as string;

  // Team-level defaults for kicks: most frequent on-field center, and the punter
  const centerCount = new Map<string, number>();
  for (const r of pbp)
    if (r.type === 'stat' && (r.s === 'pba' || r.s === 'rba')) {
      const id = fromPid(r.pid);
      if (byId.get(id)!.detailed_position === 'C') centerCount.set(id, (centerCount.get(id) ?? 0) + 1);
    }
  const teamCenter = (team: string) => {
    const best = [...centerCount].filter(([id]) => teamOf(id) === team).sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : players.find(p => p.team_id === team && p.detailed_position === 'C')!.player_id;
  };
  const punterUsed = new Map<string, string>();
  for (const r of pbp) if (r.type === 'punt') punterUsed.set(tTeam[r.t], byName(r.names[0], tTeam[r.t]));
  const teamPunter = (team: string) =>
    punterUsed.get(team) ?? players.find(p => p.team_id === team && p.detailed_position === 'P')!.player_id;

  // ---- Segment by clock rows ----
  type Seg = { rows: L[]; start: number; end: number };
  const segs: Seg[] = [];
  let cur: Seg | null = null;
  pbp.forEach((r, i) => {
    if (r.type === 'clock') {
      if (cur) cur.end = i - 1;
      cur = { rows: [], start: i, end: i };
      segs.push(cur);
    }
    if (cur) cur.rows.push(r);
  });
  if (cur) (cur as Seg).end = pbp.length - 1;
  const preamble = pbp.slice(0, segs[0].start); // init etc.

  const nonPlay = new Map<string, { count: number; examples: string[] }>();
  const addNonPlay = (type: string, example: string) => {
    const e = nonPlay.get(type) ?? { count: 0, examples: [] };
    e.count++;
    if (e.examples.length < 3) e.examples.push(example);
    nonPlay.set(type, e);
  };
  for (const r of preamble) addNonPlay(r.type, `${file} before first play`);

  const reports: PlayReport[] = [];
  const plays: L[] = [];
  const events: L[] = [];
  const states: L[] = [];
  const kickoffReceiving = new Map<number, TeamId>();
  const score: Record<string, number> = { [game.home_team_id]: 0, [game.away_team_id]: 0 };
  let timeouts = [3, 3];
  let period = 1;
  let eventId = 0;
  let driveNumber = 0;
  let driveTeam: string | null = null;
  let playOrder = 0;
  let prevAfter = 'stopped';
  const periodName = (p: number) => (p <= 4 ? `Q${p}` : 'OT');
  const sec = (min: number) => Math.ceil(min * 60 - 1e-9);
  let finalClock = 0;
  type ClockTransition = { ending: number } & (
    | { names: readonly ['timeout']; callingTeam: string; callerTimeoutsLeft: number }
    | { names: readonly Exclude<ClockEventName, 'timeout'>[]; callingTeam?: never; callerTimeoutsLeft?: never }
  );
  const checkClockSource = (lines: string, message: string): never => {
    throw new RangeError(`${lines}: ${message}`);
  };

  // Precompute which segments are plays, and each segment's period
  const segPeriod: number[] = [];
  {
    let p = 1;
    for (const s of segs) {
      segPeriod.push(p);
      for (const r of s.rows) {
        if (r.type === 'quarter') p = r.quarter;
        if (r.type === 'overtime') p = 4 + r.overtimes;
      }
    }
  }
  // NFLRB 11-4-2(5): a successful Field Goal runs at most five seconds off the Game Clock. Some legacy Field Goals
  // run six or more; the excess moves to the following Play by starting it at the five-second mark. When the Field
  // Goal ends the Period, it starts at 0:05 and the preceding Play takes the excess.
  for (const [si, s] of segs.entries()) {
    if (!s.rows.some(r => r.type === 'fieldGoalAttempt') || !s.rows.some(r => r.type === 'fieldGoal' && r.made))
      continue;
    const start = sec(s.rows[0].clock);
    const next = segs.findIndex((n, j) => j > si && typeof n.rows[0]?.clock === 'number');
    if (next < 0 || segPeriod[next] !== segPeriod[si]) {
      // The Field Goal ends the Period: it starts at 0:05 instead, and the Play before it takes the excess.
      if (start <= 5 || segPeriod[si] > 4) continue;
      const old = s.rows[0].clock;
      for (let j = si; j >= 0 && segs[j].rows[0]?.clock === old && segPeriod[j] === segPeriod[si]; j--)
        for (const r of segs[j].rows) if (r.clock === old) r.clock = 5 / 60;
      continue;
    }
    const old = segs[next].rows[0].clock;
    if (start - sec(old) <= 5) continue;
    const correctedSeconds = start - 5;
    const correctedClock = correctedSeconds / 60;
    // A warning that shares the next snap's original timestamp marks the same stopped Clock.
    if (correctedSeconds <= 120) {
      for (const segment of segs.slice(si, next))
        for (const row of segment.rows)
          if (row.type === 'twoMinuteWarning' && row.clock === old) row.clock = correctedClock;
    }
    for (const n of segs.slice(next)) {
      if (n.rows[0]?.clock !== old) break;
      for (const r of n.rows) if (r.clock === old) r.clock = correctedClock;
    }
  }
  const isPenalty = (s: Seg) => s.rows.some(r => PENALTY.includes(r.type));
  const isPlay = (s: Seg) => s.rows.some(r => ACTIONS.includes(r.type));
  const SNAPPED = ['kickoff', 'onsideKick', 'punt', 'dropback', 'handoff', 'run', 'kneel', 'fieldGoal', 'extraPoint'];
  const snapped = (s: Seg) => s.rows.some(r => SNAPPED.includes(r.type));
  const isConvSeg = (s: Seg) => s.rows.some(r => r.type === 'extraPointAttempt' || r.type === 'twoPointConversion');

  for (const [si, seg] of segs.entries()) {
    const lines = `${file}:${seg.start}–${seg.end}`;
    const clockRow = seg.rows[0];
    period = segPeriod[si];
    const rows = seg.rows;
    // Halftime: each Team's timeouts reset
    if (si > 0 && segPeriod[si] === 3 && segPeriod[si - 1] === 2) timeouts = [3, 3];
    if (si > 0 && segPeriod[si] >= 5 && segPeriod[si - 1] !== segPeriod[si]) timeouts = [2, 2];
    const startScore = { ...score };
    const startTimeouts = [...timeouts];
    // NFLRB 4-3-2(a)(2), (3): late in a half a runner out of bounds stops the Clock until the snap. When a Play starts
    // inside that window and more than 10 seconds run before the next snap, the runner was down in bounds.
    const nextSnapSeg = segs.findIndex(
      (n, j) => j > si && (isPlay(n) || isPenalty(n)) && (sec(n.rows[0].clock) > 0 || isConvSeg(n)),
    );
    const nextSnap = nextSnapSeg >= 0 ? sec(segs[nextSnapSeg].rows[0].clock) : -1;
    const ranLate =
      nextSnapSeg >= 0 &&
      segPeriod[nextSnapSeg] === segPeriod[si] &&
      ((segPeriod[si] === 2 && sec(seg.rows[0].clock) <= 120) ||
        (segPeriod[si] === 4 && sec(seg.rows[0].clock) <= 300)) &&
      sec(seg.rows[0].clock) - nextSnap > 10 &&
      !seg.rows.some(r => r.type === 'timeout' || r.type === 'twoMinuteWarning');
    // Score and timeouts change after the play; apply them once this segment is handled
    const applySegment = () => {
      for (const r of rows) {
        if (r.type === 'stat' && r.s === 'pts') score[tTeam[r.t]] += r.amt;
        if (r.type === 'timeouts') timeouts = [...r.timeouts];
      }
    };
    // Non-play legacy rows: catalogued as events the new model lacks
    for (const r of rows)
      if (!PLAY_ROWS.has(r.type) && !CLOCK_ROWS.has(r.type) && !REDUNDANT.has(r.type) && !PENALTY.includes(r.type))
        addNonPlay(r.type, `${lines} ${JSON.stringify(r).slice(0, 120)}`);
    if (!isPlay(seg) && !isPenalty(seg)) {
      reports.push({
        playId: null,
        lines,
        status: 'penalty',
        losses: [],
        notes: [
          rows
            .filter(r => r.type === 'penalty')
            .map(r => `${r.penaltyName} (${r.decision})`)
            .join('; '),
        ],
      });
      applySegment();
      continue;
    }
    const playId = plays.length + 1;
    const report: PlayReport & { penalty?: boolean } = {
      playId,
      lines,
      status: 'exact',
      losses: [],
      notes: [],
      penalty: isPenalty(seg),
    };
    reports.push(report);
    const loss = (kind: string, detail: string) => report.losses.push({ kind, detail });
    const note = (t: string) => report.notes.push(t);
    let awardedTouchback = false;
    let tdScored = false;
    const statRows = rows.map((r, i) => ({ r, i })).filter(x => x.r.type === 'stat');
    const used = new Set<number>(); // stat row positions consumed by an Event
    const find = (t: string) => rows.find(r => r.type === t);
    const findIdx = (t: string) => rows.findIndex(r => r.type === t);

    // Tackles: choose for the ending of a phase starting after row index `from`, tackler team = `defTeam`
    let lastAssist: string | null = null;
    function tackler(defTeam: string, from: number, to = rows.length): string | null {
      lastAssist = null;
      const cands = statRows.filter(
        x => x.i > from && x.i < to && !used.has(x.i) && tTeam[x.r.t] === defTeam && x.r.amt > 0,
      );
      const solo = cands.filter(x => x.r.s === 'defTckSolo');
      const ast = cands.filter(x => x.r.s === 'defTckAst');
      if (solo.length) {
        used.add(solo[0].i);
        for (const x of solo.slice(1)) {
          used.add(x.i);
          loss('extra tackler', `Additional solo tackle by ${nm(fromPid(x.r.pid))} not recorded`);
        }
        for (const x of ast) {
          used.add(x.i);
          loss(
            'omitted extra tackler',
            `Assisted tackle by ${nm(fromPid(x.r.pid))} alongside a solo tackle not recorded`,
          );
        }
        return fromPid(solo[0].r.pid);
      }
      if (ast.length) {
        used.add(ast[0].i);
        if (ast[1]) {
          used.add(ast[1].i);
          lastAssist = fromPid(ast[1].r.pid);
        }
        for (const x of ast.slice(2)) {
          used.add(x.i);
          loss(
            'omitted extra tackler',
            `Third or later tackler ${nm(fromPid(x.r.pid))} not recorded (one assist per tackle)`,
          );
        }
        return fromPid(ast[0].r.pid);
      }
      return null;
    }
    function dropTackles(from: number, to: number, why: string) {
      for (const x of statRows)
        if (
          x.i > from &&
          x.i < to &&
          !used.has(x.i) &&
          (x.r.s === 'defTckSolo' || x.r.s === 'defTckAst') &&
          x.r.amt > 0
        ) {
          used.add(x.i);
          loss(
            'unrecordable tackle',
            `${x.r.s === 'defTckSolo' ? 'Tackle' : 'Assisted tackle'} by ${nm(fromPid(x.r.pid))} ${why}`,
          );
        }
    }
    const blockers = new Set(statRows.filter(x => x.r.s === 'pba' || x.r.s === 'rba').map(x => fromPid(x.r.pid)));
    function center(team: string): string {
      const onField = [...blockers].filter(id => teamOf(id) === team && byId.get(id)!.detailed_position === 'C');
      if (onField.length === 0) {
        note(`No blocking stats; ${nm(teamCenter(team))} (team's most-used center) assumed as snapper`);
        return teamCenter(team);
      }
      if (onField.length > 1) onField.sort((a, b) => byId.get(b)!.pbk - byId.get(a)!.pbk);
      return onField[0];
    }

    const evs: L[] = [];
    type Chunk = { evs: L[]; meta: L };
    const extraChunks: Chunk[] = [];
    let curEvs = evs;
    const ev = (name: string, team: string, main: string | null, related: string | null, yg: number | null) =>
      curEvs.push({ name, team, main, related, yg, rec: true, det: null });
    const startChunk = (meta: L) => {
      const c: Chunk = { evs: [], meta };
      extraChunks.push(c);
      curEvs = c.evs;
      return c;
    };
    let playType = '';
    let possession = '';
    let ytg = 0;
    let down: number | null = clockRow.down;
    let toGo: number | null = clockRow.toGo;
    let playMain: string | null = null;
    let playRelated: string | null = null;
    let playYg: number | null = null;
    let net = 0;
    let stops = false;
    let endTeam = '';
    let endYtg: number | null = null;
    let fgDistance: number | undefined;
    let endTeamOverride: string | undefined;
    const kickOrigin = false;
    let lastSecond = false;

    function finish(team: string, carrier: string, td: boolean, from: number, allowTd = true) {
      if (td && allowTd) {
        ev('touchdown', team, carrier, null, null);
        stops = true;
        tdScored = true;
        dropTackles(from, rows.length, 'on a touchdown play');
        return 'touchdown';
      }
      let t = tackler(other(team), from);
      if (!t && ranLate && down !== null && team === possession) {
        t = leadingTackler.get(other(team)) ?? null;
        if (t)
          loss('tackler assigned', `In-bounds tackle shown by the running Clock; credited to leading tackler ${nm(t)}`);
      }
      if (t && lastAssist) ev('tackleAssist', team, carrier, lastAssist, null);
      if (t) ev('tackleInbounds', team, carrier, t, null);
      else {
        ev('playerOutbounds', team, carrier, null, null);
        note('No tackle stat → playerOutbounds');
      }
      return t ? 'tackleInbounds' : 'playerOutbounds';
    }

    const nonneg = (y: number | undefined, _who: string) => y ?? 0;
    // Fumble during a return by team B's carrier; k = index of the fumble among the Play's fumbles
    function returnFumble(
      B: string,
      carrier: string,
      k: number,
      prevIdx: number,
    ): { team: string; yds: number; split?: boolean } {
      const fumbles = rows.filter(r => r.type === 'fumble');
      const recs = rows.filter(r => r.type === 'fumbleRecovery');
      const f = fumbles[k];
      const r = recs[k];
      const fIdx = rows.indexOf(f);
      dropTackles(prevIdx, fIdx, 'before the fumble (tackle that forced it)');
      const forcer = f.names[1] ? byName(f.names[1], other(B)) : null;
      const rec = byName(r.names[0], tTeam[r.t]);
      if (r.lost) {
        // Lost fumble during a return: a separate continuation Fumble Play starts at the fumble
        const A = other(B);
        if (fumbles.length > k + 1) throw new Error('third fumble after a lost return fumble not handled');
        startChunk({
          kind: 'continuation',
          playType: 'fumble',
          possession: B,
          main: carrier,
          related: rec,
          yg: -(r.yds ?? 0),
        });
        ev('fumble', B, carrier, forcer, null);
        ev('fumbleLost', B, null, rec, null);
        ev('possessionChange', B, null, rec, null);
        ev('fumbleReturn', A, rec, null, r.yds ?? 0);
        if (finish(A, rec, r.td, fIdx) === 'touchdown') stops = true;
        return { team: A, yds: r.yds ?? 0, split: true };
      }
      ev('fumble', B, carrier, forcer, null);
      if (!r.lost) {
        if (fumbles.length > k + 1)
          throw new Error('third fumble or fumble after a return-fumble own recovery not handled');
        const a = nonneg(r.yds, r.names[0]);
        ev('fumbleRecovered', B, null, rec, a);
        const hasTackle = statRows.some(
          x =>
            x.i > fIdx &&
            !used.has(x.i) &&
            (x.r.s === 'defTckSolo' || x.r.s === 'defTckAst') &&
            x.r.amt > 0 &&
            tTeam[x.r.t] === other(B),
        );
        if (a === 0 && !hasTackle && !r.td) ev('tackleInbounds', B, null, null, null);
        else if (finish(B, rec, r.td, fIdx) === 'touchdown') stops = true;
        return { team: B, yds: a };
      }
      ev('fumbleLost', B, null, rec, null);
      ev('possessionChange', B, null, rec, null);
      if (r.yds)
        loss(
          'return after a second possession change',
          `Advance of ${r.yds} yds by ${r.names[0]} after the second possession change not recorded`,
        );
      dropTackles(fIdx, rows.length, 'after the second possession change (playerless tackle)');
      ev('tackleInbounds', other(B), null, null, null);
      return { team: other(B), yds: 0 };
    }

    try {
      if (sec(clockRow.clock) <= 0 && !isConvSeg(seg))
        throw new Error(
          `Untimed play at 0:00 (${rows
            .filter(r => ACTIONS.includes(r.type))
            .map(r => r.type)
            .join(',')}): a Game State for Plays 1–998 requires clock > 0`,
        );
      const isConversion = !!find('twoPointConversion');
      if (!snapped(seg)) {
        // Foul before the snap: a flag-only Penalty Play
        playType = 'penalty';
        possession = tTeam[clockRow.t];
        ytg = 100 - clockRow.scrimmage;
        if (clockRow.awaitingKickoff !== undefined || clockRow.awaitingAfterTouchdown) {
          down = null;
          toGo = null;
        }
        endTeam = possession;
        endYtg = ytg;
        stops = true;
      } else if (find('kickoff')) {
        playType = 'kickoff';
        // NFLRB 4-4(a): the Clock stops at the end of every free-kick down.
        stops = true;
        const k = find('kickoff')!;
        const kicker = byName(k.names[0], tTeam[k.t]);
        possession = other(tTeam[k.t]);
        ytg = clockRow.scrimmage;
        down = null;
        toGo = null;
        const travel = 100 - clockRow.scrimmage - k.yds;
        ev('kickoff', possession, null, kicker, -travel);
        playRelated = kicker;
        if (k.touchback) {
          stops = true;
          ev('touchback', possession, null, kicker, null);
          endYtg = null;
        } else {
          const ret = find('kickoffReturn')!;
          const returner = byName(ret.names[0], possession);
          playMain = returner;
          ev('kickoffReturn', possession, returner, null, ret.yds);
          if (find('fumble')) {
            const res = returnFumble(possession, returner, 0, findIdx('kickoffReturn'));
            endYtg =
              res.team === possession ? ytg + travel - ret.yds - res.yds : 100 - (ytg + travel - ret.yds) - res.yds;
            endTeamOverride = res.team;
          } else {
            finish(possession, returner, ret.td, findIdx('kickoff'));
            endYtg = ytg + travel - ret.yds;
          }
        }
        endTeam = endTeamOverride ?? possession;
        kickoffReceiving.set(playId, possession as TeamId);
      } else if (find('onsideKick')) {
        playType = 'onsideKick';
        // NFLRB 4-4(a): the Clock stops at the end of every free-kick down.
        stops = true;
        const k = find('onsideKick')!;
        const kicker = byName(k.names[0], tTeam[k.t]);
        possession = tTeam[k.t];
        ytg = 100 - clockRow.scrimmage;
        down = null;
        toGo = null;
        const rec = find('onsideKickRecovery')!;
        const recoverer = byName(rec.names[0], tTeam[rec.t]);
        playMain = kicker;
        if (rec.success) {
          const nextS = segs.slice(si + 1).find(s => isPlay(s) || isPenalty(s))!;
          const travel = nextS.rows[0].scrimmage - clockRow.scrimmage;
          note(`Onside kick distance not in legacy; derived ${travel} yds from the next spot`);
          const rel = recoverer === kicker ? null : recoverer;
          ev('onsideKick', possession, null, kicker, travel);
          ev('onsideKickSuccessful', possession, null, rel, null);
          dropTackles(-1, rows.length, 'after a successful onside kick (playerless tackle)');
          ev('tackleInbounds', possession, null, null, null);
          playRelated = rel;
          endTeam = possession;
          endYtg = ytg - travel;
          stops = true;
        } else {
          const retYds = statRows.find(x => x.r.s === 'krYds')?.r.amt ?? 0;
          const next = segs.slice(si + 1).find(s => isPlay(s) || isPenalty(s));
          const travel = 100 - clockRow.scrimmage - (next!.rows[0].scrimmage - retYds);
          note(`Onside kick distance not in legacy; derived ${travel} yds from the next spot`);
          ev('onsideKick', possession, null, kicker, travel);
          ev('onsideKickFailed', possession, null, recoverer, null);
          ev('possessionChange', possession, null, recoverer, null);
          ev('onsideKickReturn', other(possession), recoverer, null, retYds);
          playRelated = recoverer === kicker ? null : recoverer;
          finish(other(possession), recoverer, rec.td, findIdx('onsideKick'));
          endTeam = other(possession);
          endYtg = 100 - (ytg - travel) - retYds;
          stops = true;
        }
      } else if (find('punt')) {
        playType = 'punt';
        const p = find('punt')!;
        const punter = byName(p.names[0], tTeam[p.t]);
        possession = tTeam[p.t];
        ytg = 100 - clockRow.scrimmage;
        ev('snap', possession, punter, center(possession), null);
        note('Long snapper not in legacy; center used');
        playMain = punter;
        stops = true;
        if (p.touchback) {
          ev('punt', possession, punter, null, ytg);
          if (p.yds !== ytg)
            loss('touchback kick depth', `Punt travelled ${p.yds} yds; recorded as ${ytg} (to the goal line)`);
          ev('possessionChange', possession, null, null, null);
          ev('touchback', other(possession), null, punter, null);
          endYtg = null;
        } else {
          const ret = find('puntReturn')!;
          const returner = byName(ret.names[0], other(possession));
          ev('punt', possession, punter, null, p.yds);
          ev('possessionChange', possession, null, returner, null);
          ev('puntReturn', other(possession), returner, null, ret.yds);
          playRelated = returner;
          if (find('fumble')) {
            const res = returnFumble(other(possession), returner, 0, findIdx('puntReturn'));
            endYtg =
              res.team === other(possession)
                ? 100 - (ytg - p.yds) - ret.yds - res.yds
                : ytg - p.yds + ret.yds - res.yds;
            endTeamOverride = res.team;
          } else {
            finish(other(possession), returner, ret.td, findIdx('punt'));
            endYtg = 100 - (ytg - p.yds) - ret.yds;
          }
        }
        endTeam = endTeamOverride ?? other(possession);
      } else if (find('extraPointAttempt') || find('fieldGoalAttempt')) {
        const isFg = !!find('fieldGoalAttempt');
        playType = isFg ? 'fieldGoal' : 'extraPoint';
        const res = find(isFg ? 'fieldGoal' : 'extraPoint')!;
        const kicker = byName(res.names[0], tTeam[res.t]);
        possession = tTeam[res.t];
        ytg = 100 - clockRow.scrimmage;
        if (!isFg) {
          down = null;
          toGo = null;
        }
        const holder = teamPunter(possession);
        note('Holder and long snapper not in legacy; punter holds, center snaps');
        ev('snap', possession, holder, center(possession), null);
        const pre = isFg ? 'fieldGoal' : 'extraPoint';
        ev(`${pre}Kick`, possession, kicker, null, null);
        ev(`${pre}${res.made ? 'Good' : 'Missed'}`, possession, kicker, null, null);
        if (isFg && res.made) {
          playYg = res.yds;
          fgDistance = res.yds;
        }
        if (isFg && !res.made) note(`Missed FG distance ${res.yds} yds derivable from yards to goal + 17`);
        playMain = kicker;
        stops = true;
        endTeam = isFg && !res.made ? other(possession) : possession;
        endYtg = null;
      } else {
        // Scrimmage actions: rush, pass, kneel, and two-point conversions
        const drop = find('dropback');
        const hand = find('handoff');
        const run = find('run');
        const kneel = find('kneel');
        const qbName = (kneel ?? drop ?? hand)!.names[0];
        const qbTeam = tTeam[(kneel ?? drop ?? hand)!.t];
        const qb = byName(qbName, qbTeam);
        possession = qbTeam;
        ytg = 100 - clockRow.scrimmage;
        if (isConversion) {
          down = null;
          toGo = null;
        }
        ev('snap', possession, qb, center(possession), null);
        playMain = qb;
        let carrier = qb;
        let sackAssist: string | null = null;
        if (kneel) {
          playType = 'rush';
          ev('kneel', possession, qb, null, kneel.yds);
          endTeam = possession;
          endYtg = ytg - kneel.yds;
          playYg = kneel.yds;
        } else {
          playType = isConversion ? 'twoPointConversion' : run ? 'rush' : 'pass';
          let movement = 0;
          let actionTd = false;
          let actionIdx = -1;
          if (run) {
            if (drop) {
              ev('dropback', possession, qb, null, null);
              note('Scramble (dropback → QB run) classified Rush');
            } else if (hand!.names.length > 1) {
              carrier = byName(hand!.names[1], possession);
              ev('handoff', possession, carrier, qb, null);
              playMain = carrier;
              playRelated = qb;
            }
            ev('run', possession, carrier, null, run.yds);
            movement = run.yds;
            actionTd = run.td;
            actionIdx = findIdx('run');
          } else {
            ev('dropback', possession, qb, null, null);
            const comp = find('passComplete');
            const inc = find('passIncomplete');
            const sack = find('sack');
            const intc = find('interception');
            if (comp) {
              carrier = byName(comp.names[1], possession);
              ev('passComplete', possession, qb, carrier, comp.yds);
              playRelated = carrier;
              movement = comp.yds;
              actionTd = comp.td;
              actionIdx = findIdx('passComplete');
            } else if (inc) {
              const rec = inc.names[1] ? byName(inc.names[1], possession) : null;
              ev('passIncomplete', possession, qb, rec, inc.yds ?? null);
              playRelated = rec;
              stops = true;
              for (const x of statRows)
                if (x.r.s === 'defPssDef') {
                  used.add(x.i);
                  loss('pass defended', `Pass defended by ${nm(fromPid(x.r.pid))} not recorded`);
                }
              if (isConversion) ev('twoPointConversionFailed', possession, null, null, null);
              endTeam = possession;
              endYtg = ytg;
              playYg = isConversion ? null : 0;
            } else if (sack) {
              const sacker = byName(sack.names[1], other(possession));
              ev('sack', possession, qb, sacker, sack.yds);
              playRelated = sacker;
              movement = sack.yds;
              actionIdx = findIdx('sack');
              for (const x of statRows)
                if (x.r.s === 'skAlw') {
                  used.add(x.i);
                  loss('sack allowed', `Sack allowed by ${nm(fromPid(x.r.pid))} not recorded`);
                }
              // sacker's tackle stat is represented by the sack itself
              for (const x of statRows)
                if ((x.r.s === 'defTckSolo' || x.r.s === 'defTckAst') && fromPid(x.r.pid) === sacker) used.add(x.i);
              if (!find('fumble')) {
                const others = statRows.filter(
                  x => !used.has(x.i) && x.r.s === 'defTckAst' && x.r.amt > 0 && tTeam[x.r.t] === other(possession),
                );
                if (others[0]) {
                  used.add(others[0].i);
                  sackAssist = fromPid(others[0].r.pid);
                }
              }
            } else if (intc) {
              const ret = find('interceptionReturn')!;
              const interceptor = byName(intc.names[0], tTeam[intc.t]);
              playRelated = interceptor;
              for (const x of statRows)
                if (x.r.s === 'defPssDef') {
                  used.add(x.i);
                }
              let iy = intc.yds;
              if (iy > ytg) {
                loss('interception depth', `Interception ${iy} yds downfield capped at goal line (${ytg})`);
                iy = ytg;
              }
              ev('interception', possession, qb, interceptor, iy);
              if (isConversion) {
                if (ret.yds)
                  loss(
                    'conversion return',
                    `Interception return of ${ret.yds} yds on a two-point conversion not recorded`,
                  );
                dropTackles(-1, rows.length, 'on a two-point interception return');
                ev('twoPointConversionFailed', possession, null, null, null);
                endTeam = possession;
                endYtg = null;
              } else {
                ev('possessionChange', possession, null, interceptor, null);
                const B = other(possession);
                if (ret.touchback) {
                  if (ret.yds) loss('touchback return', `Return of ${ret.yds} yds before touchback recorded as 0`);
                  ev('interceptionReturn', B, interceptor, null, 0);
                  ev('touchback', B, interceptor, null, null);
                  dropTackles(-1, rows.length, 'on an interception touchback');
                  awardedTouchback = true;
                  endYtg = null;
                } else {
                  ev('interceptionReturn', B, interceptor, null, ret.yds);
                  if (find('fumble')) {
                    const res = returnFumble(B, interceptor, 0, findIdx('interceptionReturn'));
                    endTeam = res.team;
                    endYtg = res.team === B ? 100 - (ytg - iy) - ret.yds - res.yds : ytg - iy + ret.yds - res.yds;
                    net = iy - ret.yds - (res.split ? 0 : res.yds);
                  } else {
                    finish(B, interceptor, ret.td, findIdx('interception'));
                    endYtg = 100 - (ytg - iy) - ret.yds;
                    endTeam = B;
                    net = iy - ret.yds;
                  }
                }
                if (ret.touchback) {
                  endTeam = B;
                  net = iy;
                }
                playYg = ret.touchback ? null : net; // touchback: Rulebook award computed by validator
                stops = true;
              }
              actionIdx = -2; // fully handled
            } else if (!find('fumble')) {
              throw new Error(
                `Unrecognised pass outcome: ${rows
                  .filter(r => r.type !== 'stat')
                  .map(r => r.type)
                  .join(',')}`,
              );
            }
          }
          if (actionIdx === -2) {
            // interception handled
          } else if (find('fumble')) {
            const fumbles = rows.filter(r => r.type === 'fumble');
            const recs = rows.filter(r => r.type === 'fumbleRecovery');
            const f1 = fumbles[0];
            const r1 = recs[0];
            const fIdx = findIdx('fumble');
            dropTackles(-1, fIdx, 'before the fumble (tackle that forced it)');
            const fumbler = byName(f1.names[0], possession);
            const forcer = f1.names[1] ? byName(f1.names[1], other(possession)) : null;
            const direct = !run && !find('passComplete') && !find('sack');
            let spot: number | null = null;
            if (direct) {
              // direct dropback fumble: distance behind the line is recorded on the fumble Event (−10..−2)
              const before: number = r1.ydsBefore ?? 0;
              spot = Math.min(-2, Math.max(-10, before));
              if (spot !== before)
                loss('fumble spot', `Dropback fumble at ${before} yds is outside the allowed −10..−2 range`);
              movement += spot;
            }
            ev('fumble', possession, fumbler, forcer, spot);
            const recoverer = byName(r1.names[0], tTeam[r1.t]);
            if (!r1.lost) {
              const lostSecond = fumbles.length > 1 && recs[1]?.lost ? (recs[1].yds ?? 0) : 0;
              let adv = nonneg(r1.yds, r1.names[0]) - lostSecond;
              ev('fumbleRecovered', possession, null, recoverer, adv);
              let carrier2 = recoverer;
              let lastIdx = fIdx;
              let endPos = possession;
              if (fumbles.length > 1) {
                // second fumble by the recovering Player
                const f2 = fumbles[1];
                const r2 = recs[1];
                const f2Idx = rows.indexOf(f2);
                dropTackles(fIdx, f2Idx, 'before the second fumble (tackle that forced it)');
                const forcer2 = f2.names[1] ? byName(f2.names[1], other(possession)) : null;
                ev('fumble', possession, recoverer, forcer2, null);
                const rec2 = byName(r2.names[0], tTeam[r2.t]);
                if (!r2.lost) {
                  const a2 = nonneg(r2.yds, r2.names[0]);
                  ev('fumbleRecovered', possession, null, rec2, a2);
                  carrier2 = rec2;
                  adv += a2;
                  lastIdx = f2Idx;
                } else {
                  ev('fumbleLost', possession, null, rec2, null);
                  ev('possessionChange', possession, null, rec2, null);
                  // Clash records no return after a lost second fumble. To keep the legacy spot, the return is moved
                  // onto the first recovery's advance (the second fumble happens that much further back).
                  if (r2.yds) {
                    if (r2.td) throw new Error('Second-fumble return touchdown is not representable');
                    loss('second-fumble return', `Return of ${r2.yds} yds moved onto the first recovery's advance`);
                  }
                  dropTackles(rows.indexOf(r2), rows.length, 'after a second-fumble recovery (playerless tackle)');
                  ev('tackleInbounds', other(possession), null, null, null);
                  stops = true; // NFLRB: a change of possession stops the Clock, as for a single lost fumble
                  endPos = other(possession);
                  carrier2 = '';
                }
              }
              const rLast = fumbles.length > 1 ? recs[1] : r1;
              if (carrier2 === '') {
                // second fumble lost: handled above
              } else if (isConversion) {
                if (rLast.td) {
                  ev('twoPointConversionGood', possession, carrier2, null, null);
                  dropTackles(lastIdx, rows.length, 'on a successful two-point conversion');
                } else {
                  const hasTackle = statRows.some(
                    x =>
                      x.i > lastIdx &&
                      !used.has(x.i) &&
                      (x.r.s === 'defTckSolo' || x.r.s === 'defTckAst') &&
                      x.r.amt > 0,
                  );
                  if (adv === 0 && !hasTackle) ev('tackleInbounds', possession, null, null, null);
                  else finish(possession, carrier2, false, lastIdx, false);
                  ev('twoPointConversionFailed', possession, null, null, null);
                }
              } else {
                const hasTackle = statRows.some(
                  x =>
                    x.i > lastIdx &&
                    !used.has(x.i) &&
                    (x.r.s === 'defTckSolo' || x.r.s === 'defTckAst') &&
                    x.r.amt > 0 &&
                    tTeam[x.r.t] === other(possession),
                );
                if (adv === 0 && !hasTackle && !rLast.td) ev('tackleInbounds', possession, null, null, null);
                else if (finish(possession, carrier2, rLast.td, lastIdx) === 'touchdown') stops = true;
              }
              endTeam = endPos;
              endYtg = endPos === possession ? ytg - movement - adv : null;
              net = movement + adv;
            } else {
              ev('fumbleLost', possession, null, recoverer, null);
              if (isConversion) {
                if (r1.yds)
                  loss('conversion return', `Fumble return of ${r1.yds} yds on a two-point conversion not recorded`);
                dropTackles(fIdx, rows.length, 'after a two-point fumble recovery');
                ev('tackleInbounds', possession, null, null, null);
                ev('twoPointConversionFailed', possession, null, null, null);
                endTeam = possession;
              } else {
                ev('possessionChange', possession, null, recoverer, null);
                const B = other(possession);
                if (r1.touchback && fumbles.length === 1) {
                  // Legacy carries the recovery back to the goal line and calls it a touchback, which 11-6-1 forbids
                  // (the recoverer supplied the impetus). Recorded as a recovery in the end zone, a touchback with no
                  // return (user decision), keeping the legacy result.
                  if (r1.yds)
                    loss('touchback return', `Fumble return of ${r1.yds} yds before touchback recorded as none`);
                  ev('touchback', B, recoverer, null, null);
                  dropTackles(fIdx, rows.length, 'on a fumble touchback');
                  awardedTouchback = true;
                  endTeam = B;
                  endYtg = null;
                  stops = true;
                } else {
                  ev('fumbleReturn', B, recoverer, null, r1.yds);
                  if (fumbles.length > 1) {
                    const res = returnFumble(B, recoverer, 1, rows.indexOf(r1));
                    endTeam = res.team;
                    endYtg =
                      res.team === B ? 100 - (ytg - movement) - r1.yds - res.yds : ytg - movement + r1.yds - res.yds;
                    net = movement - r1.yds - (res.split ? 0 : res.yds);
                  } else {
                    finish(B, recoverer, r1.td, fIdx);
                    endTeam = B;
                    endYtg = 100 - (ytg - movement) - r1.yds;
                    net = movement - r1.yds;
                  }
                  stops = true;
                }
              }
            }
            playYg = isConversion ? null : net;
          } else if (find('passIncomplete')) {
            // done
          } else {
            // ordinary completion / run / sack ending
            const isSack = !!find('sack');
            let ending: string;
            if (isConversion) {
              if (actionTd) {
                ev('twoPointConversionGood', possession, carrier, null, null);
                dropTackles(-1, rows.length, 'on a successful two-point conversion');
                ending = 'good';
              } else {
                if (isSack) {
                  if (sackAssist) ev('tackleAssist', possession, qb, sackAssist, null);
                  ev('tackleInbounds', possession, qb, playRelated!, null);
                  dropTackles(-1, rows.length, 'beyond the sacker');
                  ending = 'tackleInbounds';
                } else ending = finish(possession, carrier, false, -1, false);
                ev('twoPointConversionFailed', possession, null, null, null);
              }
              playYg = null;
            } else {
              if (isSack) {
                const sacker = playRelated!;
                if (sackAssist) ev('tackleAssist', possession, qb, sackAssist, null);
                ev('tackleInbounds', possession, qb, sacker, null);
                dropTackles(-1, rows.length, 'beyond the sacker');
                ending = 'tackleInbounds';
              } else ending = finish(possession, carrier, actionTd, -1);
              playYg = movement;
              if (ending === 'touchdown') stops = true;
              // NFLRB 11-5-1: the ball carrier downed or out of bounds in his own end zone is a safety. Clash records
              // it as `tackleInbounds → safety`, so an untackled runner is credited to the leading tackler.
              if (rows.some(r => (r.type === 'sack' || r.type === 'run') && r.safety)) {
                const downed = isSack ? qb : carrier;
                const last = curEvs.at(-1);
                if (last?.name === 'playerOutbounds') {
                  const tackler = leadingTackler.get(other(possession)) ?? null;
                  if (!tackler) throw new Error('Safety out of bounds without a tackler to credit');
                  last.name = 'tackleInbounds';
                  last.related = tackler;
                  loss('tackler assigned', `Safety requires a tackle; credited to leading tackler ${nm(tackler)}`);
                }
                ev('safety', possession, downed, null, null);
                stops = true;
              }
            }
            endTeam = possession;
            endYtg = actionTd ? null : ytg - movement;
          }
        }
      }
      if (isPenalty(seg)) {
        const pens = rows.filter(r => r.type === 'penalty');
        const pc = rows.find(r => r.type === 'penaltyCount');
        const offset = pc?.offsetStatus === 'offset';
        const accepted = pens.filter(p => p.decision === 'accept');
        const declined = pens.filter(p => p.decision !== 'accept');
        if (accepted.length > 1) throw new Error('Two accepted penalties on one play');
        if (pens.length > 2) throw new Error('More than two fouls on one play');
        const walk = (list: L[], recordedOnly: boolean, startTeam = possession, startY = ytg) => {
          let team = startTeam;
          let y = startY;
          for (const e of list) {
            if (recordedOnly && !e.rec) continue;
            if (e.name === 'possessionChange') {
              team = other(team);
              y = 100 - y;
            } else if (e.yg !== null && MOVE.has(e.name)) y -= e.yg;
          }
          return { team, y };
        };
        // Flags at the legacy position: after the first action Event (at the start when nothing was snapped)
        const AFTER = [
          'dropback',
          'handoff',
          'punt',
          'kickoff',
          'onsideKick',
          'fieldGoalKick',
          'extraPointKick',
          'kneel',
        ];
        let pos = evs.findIndex(e => AFTER.includes(e.name));
        pos = pos >= 0 ? pos + 1 : evs.length ? 1 : 0;
        const flagTeam = walk(evs.slice(0, pos), false).team;
        const foulDetails = (p: L) => {
          const base = FOULS[p.penaltyName];
          if (!base) throw new Error(`Unsupported foul ${p.penaltyName}`);
          if (p.names?.length) return base;
          const side = tTeam[p.t] === flagTeam ? 'offensive' : 'defensive';
          const v = side + base[0].toUpperCase() + base.slice(1);
          if (!TEAM_FOULS.has(v)) throw new Error(`Unnamed team foul ${v} not supported`);
          return v;
        };
        const flagEvs = pens.map(p => {
          const fouler = p.names?.length ? byName(p.names[0], tTeam[p.t]) : null;
          const mine = fouler !== null && teamOf(fouler) === flagTeam;
          return {
            name: 'flag',
            team: flagTeam,
            main: mine ? fouler : null,
            related: fouler && !mine ? fouler : null,
            yg: null as number | null,
            rec: true,
            det: foulDetails(p),
            _fouler: fouler,
          };
        });
        evs.splice(pos, 0, ...flagEvs);
        const named = flagEvs.map(f => f._fouler).filter((x): x is string => x !== null);
        const slots = (team: string, offsetSlots: boolean, a?: L) => {
          if (offsetSlots)
            return {
              main: named.find(id => teamOf(id) === team) ?? null,
              related: named.find(id => teamOf(id) !== team) ?? null,
            };
          const pick = (a?.names?.length ? byName(a.names[0], tTeam[a.t]) : null) ?? named[0] ?? null;
          if (!pick) return { main: null, related: null };
          return teamOf(pick) === team ? { main: pick, related: null } : { main: null, related: pick };
        };
        const outcome = (name: string, list: L[], det: string | null, yg: number | null, startTeam = possession) =>
          list.push({ name, team: walk(list, true, startTeam).team, main: null, related: null, yg, rec: true, det });
        // NFLRB 9-5-1-Item 4: a receiving-team foul during a Punt whose kick stands is enforced from the end of the
        // kick or the foul spot. Legacy marks it as neither a spot foul nor a tack-on and enforces it from the end of
        // the kick, so the foul spot is placed there.
        const basis = (a: L, kickEnd = false) =>
          a.tackOn ? 'tackOn' : a.spotFoul ? 'spotFoul' : kickEnd ? 'kickEndOrFoulSpot' : 'scrimmage';
        // Spec Q9: a spot foul's flag records the foul spot, measured from the action's start in the flag Team's
        // direction. Legacy data has no foul spot, so it is placed the official penalty distance from the legacy next
        // spot. Without a usable next spot or distance, the foul spot is the enforcement base and the yards are kept.
        const locate = (a: L, acceptTeam: string, baseY: number, y: number, kickEnd = false) => {
          const placeFlag = (foul: number) => {
            const flagEv = flagEvs[pens.indexOf(a)];
            if (!flagEv) return;
            const foulForFlag = flagEv.team === acceptTeam ? foul : 100 - foul;
            const startForFlag = flagEv.team === possession ? ytg : 100 - ytg;
            flagEv.yg = startForFlag - foulForFlag;
          };
          if (basis(a, kickEnd) === 'kickEndOrFoulSpot') {
            placeFlag(baseY);
            return { accepted: y, result: baseY - y };
          }
          if (basis(a, kickEnd) !== 'spotFoul') return { accepted: y, result: baseY - y };
          const nextY = tTeam[a.possessionAfter] === acceptTeam ? 100 - a.scrimmageAfter : null;
          const official = (tTeam[a.t] === acceptTeam ? -1 : 1) * Math.abs(a.yds);
          let foul = baseY;
          let accepted = y;
          if (nextY !== null && official !== 0 && nextY + official >= 1 && nextY + official <= 99) {
            foul = nextY + official;
            accepted = official;
          } else
            loss(
              'spot foul located at the enforcement base',
              `${a.penaltyName}: no usable legacy next spot or distance`,
            );
          placeFlag(foul);
          return { accepted, result: foul - accepted };
        };
        // Actual enforced yards from the effective spot to the legacy next spot; null when direction or team disagree
        const enforced = (a: L, spot: { team: string; y: number }) => {
          if (tTeam[a.possessionAfter] !== spot.team) return null;
          const y = spot.y - (100 - a.scrimmageAfter);
          const foulerHasBall = tTeam[a.t] === spot.team;
          if (y !== 0 && (foulerHasBall ? y > 0 : y < 0)) return null;
          return y;
        };
        const approx = (a: L, team: string) => {
          if (a.yds < 0 && tTeam[a.t] !== team)
            throw new Error(`Legacy enforced ${a.penaltyName} by the defense ${-a.yds} yd against the offended team`);
          loss(
            'penalty enforcement approximated',
            `${a.penaltyName}: legacy next spot does not follow from the enforcement; recorded ${a.yds} yds`,
          );
          return (tTeam[a.t] === team ? -1 : 1) * a.yds;
        };
        const presnap = !snapped(seg);
        const liveNext = segs.findIndex(
          (s2, j) => j > si && (isPlay(s2) || isPenalty(s2)) && sec(s2.rows[0].clock) > 0,
        );
        const clockLeft = liveNext >= 0 && segPeriod[liveNext] === period;
        const nextSeg = segs.slice(si + 1).find(s2 => isPlay(s2) || isPenalty(s2));
        const nextPoss = nextSeg ? tTeam[nextSeg.rows[0].t] : undefined;
        const keepTurnover =
          offset && !presnap && playType === 'punt' && nextPoss !== undefined && nextPoss !== possession;
        if (keepTurnover) {
          // Offsetting fouls after the change of possession: the receiving team keeps the ball
          const spot = walk(evs, true);
          startChunk({
            kind: 'penalty',
            playType: 'penalty',
            possession: spot.team,
            ytg: spot.y,
            ...slots(spot.team, true),
            yg: 0,
            drive: 'none',
            downFrom: { down, toGo, gained: 0, sameTeam: false, kick: false },
          });
          outcome('penaltiesOffset', curEvs, null, null, spot.team);
          if (!clockLeft)
            throw new Error(
              'Offsetting fouls after the action expired the Clock: a separate Penalty Play would start at 0:00',
            );
        } else if (offset) {
          for (const e of evs) if (!PEN.has(e.name)) e.rec = false;
          outcome('penaltiesOffset', evs, null, null);
          playType = 'penalty';
          ({ main: playMain, related: playRelated } = slots(possession, true));
          playYg = 0;
          endTeam = possession;
          endYtg = ytg;
          stops = true;
          tdScored = false;
        } else if (!accepted.length) {
          if (presnap) throw new Error('Declined foul before the snap: neither action nor enforcement to record');
          for (const _ of declined) outcome('penaltyDeclined', evs, null, null);
        } else {
          const a = accepted[0];
          const afterTeam = tTeam[a.possessionAfter];
          const kickoffish = playType === 'kickoff' || playType === 'onsideKick';
          const chg = evs.some(e => e.name === 'possessionChange' && e.rec);
          const endState = walk(evs, true);
          const turnoverStands = kickoffish
            ? afterTeam === possession
            : (playType === 'punt' || chg) && afterTeam !== possession && afterTeam === endState.team;
          const mode = presnap ? 'single' : a.tackOn ? 'keep' : turnoverStands ? 'returnCancel' : 'single';
          if (mode === 'single') {
            for (const e of evs) if (!PEN.has(e.name)) e.rec = false;
            for (const _ of declined) outcome('penaltyDeclined', evs, null, null);
            const raw = enforced(a, { team: possession, y: ytg }) ?? approx(a, possession);
            const located = locate(a, possession, ytg, raw);
            const y = ytg - located.result;
            outcome('penaltyAccepted', evs, basis(a), located.accepted);
            if (playType === 'kickoff' || playType === 'onsideKick')
              throw new Error(
                'Foul cancels a kickoff and forces a re-kick: a Penalty Play replacing a kickoff fits no Drive rule',
              );
            playType = 'penalty';
            ({ main: playMain, related: playRelated } = slots(possession, false, a));
            playYg = y;
            tdScored = false;
          } else {
            if (mode === 'returnCancel') {
              const rs = evs.findIndex((e, i) => i >= pos && /Return$/.test(e.name));
              if (rs >= 0) for (let i = rs; i < evs.length; i++) if (!PEN.has(evs[i].name)) evs[i].rec = false;
            }
            let spot = walk(evs, true);
            let y = enforced(a, spot);
            if (
              y === null &&
              mode === 'returnCancel' &&
              evs.some(e => !e.rec) &&
              !evs.some(e => !e.rec && e.name === 'touchdown')
            ) {
              for (const e of evs) e.rec = true;
              spot = walk(evs, true);
              y = enforced(a, spot);
              if (y !== null)
                loss(
                  'return kept despite spot foul',
                  `${a.penaltyName}: legacy cancelled the return; kept so the enforcement direction stays valid`,
                );
            }
            if (y === null) y = approx(a, spot.team);
            const kickEnd =
              mode === 'returnCancel' && playType === 'punt' && tTeam[a.t] !== possession && !a.tackOn && !a.spotFoul;
            const located = locate(a, spot.team, spot.y, y, kickEnd);
            y = spot.y - located.result;
            // The action expired the Clock: it ends at 0:01 and the separate Penalty Play takes the last second
            if (!clockLeft) lastSecond = true;
            for (const _ of declined) outcome('penaltyDeclined', evs, null, null);
            startChunk({
              kind: 'penalty',
              playType: 'penalty',
              possession: spot.team,
              ytg: spot.y,
              ...slots(spot.team, false, a),
              yg: y,
              // Enforcement after a free kick, like post-turnover enforcement, belongs to no Drive (user decision).
              drive: kickoffish || spot.team !== possession ? 'none' : 'same',
              downFrom: {
                down,
                toGo,
                gained: ytg - spot.y,
                sameTeam: spot.team === possession && !kickoffish,
                kick: kickoffish,
              },
            });
            outcome('penaltyAccepted', curEvs, basis(a, kickEnd), located.accepted, spot.team);
          }
          endTeam = afterTeam;
          endYtg = 100 - a.scrimmageAfter;
          stops = true;
        }
      }
    } catch (e) {
      // No new-model branch could be built: the play is dropped and the game continues
      report.status = 'untranslatable';
      report.untranslatable = (e as Error).message;
      report.playId = null;
      applySegment();
      continue;
    }
    if (awardedTouchback) {
      const n = segs.find((s, j) => j > si && (isPlay(s) || isPenalty(s)));
      const awardedYtg = 100 - n!.rows[0].scrimmage; // receiving Team's yards to goal
      playYg = ytg - (100 - awardedYtg);
      (report as L)._awardedYtg = awardedYtg;
    }

    // Unused informative stats → fidelity losses
    for (const x of statRows) {
      if (used.has(x.i)) continue;
      const s = x.r.s;
      if (s === 'defTckSolo' || s === 'defTckAst') {
        if (x.r.amt > 0) loss('unrecordable tackle', `${s} by ${nm(fromPid(x.r.pid))} not attached to any Event`);
      } else if (s === 'defPssDef') loss('pass defended', `Pass defended by ${nm(fromPid(x.r.pid))} not recorded`);
      else if (s === 'skAlw') loss('sack allowed', `Sack allowed by ${nm(fromPid(x.r.pid))} not recorded`);
    }
    const pb = statRows.filter(x => ['pba', 'rba'].includes(x.r.s)).length;
    if (pb) loss('blocking participation', `${pb} blocking assignments (pba/rba with wins) not recorded`);
    if (Math.abs(clockRow.clock * 60 - Math.round(clockRow.clock * 60)) > 1e-6)
      loss('sub-second clock', `Clock ${(clockRow.clock * 60).toFixed(2)}s stored as ${sec(clockRow.clock)}s`);
    if (report.untranslatable) report.status = 'approximated';
    else {
      const material = report.losses.filter(
        l => !['blocking participation', 'sub-second clock', 'pass defended', 'omitted extra tackler'].includes(l.kind),
      );
      report.status = material.length ? 'loss' : 'exact';
    }

    // A turnover on downs awards the opponent the dead-ball spot before any Clock Play.
    const turnoverOnDowns =
      (playType === 'rush' || playType === 'pass') &&
      endTeam === possession &&
      rows.some(row => row.type === 'turnoverOnDowns');
    if (turnoverOnDowns) {
      endTeam = other(possession);
      if (endYtg !== null) endYtg = 100 - endYtg;
    }

    // Field-position continuity against the next translated play
    const nextIdx = segs.findIndex((s, j) => j > si && (isPlay(s) || isPenalty(s)));
    const next = nextIdx >= 0 ? segs[nextIdx] : null;
    const penaltyBetween = next ? segs.slice(si + 1, nextIdx).some(isPenalty) : false;
    if (
      next &&
      !isPenalty(seg) &&
      endYtg !== null &&
      !tdScored &&
      playType !== 'twoPointConversion' &&
      !penaltyBetween &&
      segPeriod[nextIdx] === period &&
      playType !== 'extraPoint'
    ) {
      const nTeam = tTeam[next.rows[0].t];
      const nYtg = 100 - next.rows[0].scrimmage;
      const okSpot = nTeam === endTeam && nYtg === endYtg;
      if (!okSpot) note(`Spot check: Events end ${endTeam} ${endYtg} to goal; legacy next spot ${nTeam} ${nYtg}`);
    }

    // Turnover reclassification: an effective interception or lost fumble re-types a Rush or Pass Play
    if (playType === 'rush' || playType === 'pass') {
      const eff = evs.filter(e => e.rec && !PEN.has(e.name));
      const ti = eff.findIndex(
        (e, i) =>
          e.name === 'interception' ||
          e.name === 'fumbleLost' ||
          (e.name === 'fumble' && eff[i + 1]?.name === 'possessionChange'),
      );
      if (ti >= 0) {
        const t = eff[ti];
        if (t.name === 'interception') {
          playType = 'interception';
          playMain = t.main;
          playRelated = t.related;
        } else {
          playType = 'fumble';
          const f = eff
            .slice(0, ti + 1)
            .reverse()
            .find(e => e.name === 'fumble')!;
          playMain = f.main;
          playRelated = t.name === 'fumbleLost' ? t.related : null;
        }
      }
    }

    // Drive grouping
    let dn: number | null = null;
    let po: number | null = null;
    if (playType === 'kickoff' || playType === 'onsideKick' || kickOrigin) driveTeam = null;
    else if (playType === 'extraPoint' || playType === 'twoPointConversion') {
      if (driveTeam === possession) {
        playOrder++;
        dn = driveNumber;
        po = playOrder;
      } else note('Conversion after a defensive or transition touchdown: Transition Play (no Drive)');
    } else {
      if (driveTeam !== possession) {
        driveNumber++;
        driveTeam = possession;
        playOrder = 0;
      }
      playOrder++;
      dn = driveNumber;
      po = playOrder;
    }

    // The next action describes the old elapsed-time allocation. Intervening source observations can split it.
    const clockSec = sec(clockRow.clock);
    const nextAny = nextSnapSeg;
    const samePeriodNext = nextAny >= 0 && segPeriod[nextAny] === period;
    const nextAction = nextAny < 0 ? undefined : segs[nextAny];
    const clockOnly = segs
      .slice(si + 1, nextAny < 0 ? undefined : nextAny)
      .filter((_, offset) => segPeriod[si + offset + 1] === period);
    const clockRows = [...rows, ...clockOnly.flatMap(segment => segment.rows)];
    const gameOver = clockRows.find(row => row.type === 'gameOver');
    const left = samePeriodNext ? nextSnap : gameOver && period > 4 ? sec(gameOver.clock) : 0;
    const untimed = playType === 'extraPoint' || playType === 'twoPointConversion';
    const stopsOnAction = stops || rows.some(row => row.type === 'turnoverOnDowns');
    const markers: ClockTransition[] = [];
    for (const row of clockRows) {
      if (row.type === 'twoMinuteWarning') {
        if (typeof row.clock !== 'number' || (period !== 2 && period < 4) || sec(row.clock) > 120)
          checkClockSource(lines, 'Invalid Two-Minute Warning marker');
        markers.push({ names: ['twoMinuteWarning'], ending: sec(row.clock) });
      }
      if (row.type === 'timeout') {
        const callingTeam = tTeam[row.t];
        if (!callingTeam || !Number.isInteger(row.numLeft) || typeof row.clock !== 'number')
          checkClockSource(lines, 'Timeout marker has no valid calling Team, time, or remaining count');
        const repeatsSnap = row.clock === clockRow.clock;
        const corroboratedTime = clockOnly.find(segment => segment.rows.includes(row))?.rows[0]?.clock;
        const observed = typeof corroboratedTime === 'number' ? sec(corroboratedTime) : left;
        const ending = repeatsSnap ? observed : sec(row.clock);
        if (repeatsSnap) note(`Timeout timing inferred at ${ending}s from the next same-Period Clock observation`);
        markers.push({ names: ['timeout'], ending, callingTeam, callerTimeoutsLeft: row.numLeft });
      }
    }
    const firstMarker = markers[0];
    const explicitRunoffStart = clockOnly.find(segment => typeof segment.rows[0]?.clock === 'number')?.rows[0]?.clock;
    const closesPeriod =
      !samePeriodNext &&
      clockRows.some(row => row.type === 'gameOver' || row.type === 'quarter' || row.type === 'overtime');
    const endOfAction = untimed
      ? clockSec
      : typeof explicitRunoffStart === 'number' && !stopsOnAction
        ? sec(explicitRunoffStart)
        : firstMarker
          ? firstMarker.ending
          : left;
    if (endOfAction < left || endOfAction > clockSec)
      checkClockSource(lines, 'Clock observations cannot be ordered around the action');
    const duration = clockSec - endOfAction;
    // Late out-of-bounds actions stop the Clock until the snap.
    const ending = curEvs.filter(e => e.rec && !PEN.has(e.name)).at(-1)?.name;
    const lateWindow = (period === 2 && endOfAction <= 120) || (period >= 4 && endOfAction <= 300);
    const outOfBoundsStop =
      (playType === 'rush' || playType === 'pass') &&
      ending === 'playerOutbounds' &&
      !curEvs.some(e => e.rec && e.name === 'possessionChange') &&
      lateWindow &&
      duration <= 10;
    const after = endOfAction === 0 ? 'expired' : untimed || stopsOnAction || outOfBoundsStop ? 'stopped' : 'running';
    if (closesPeriod && !firstMarker && duration > 0 && left === 0 && typeof explicitRunoffStart !== 'number')
      loss('ambiguous Period runoff', 'No independent end-of-action Clock. Preserved the legacy Duration.');
    if (period > 4 && gameOver) finalClock = left;

    // Output: the main Play plus split Plays (continuation Fumble, separate penalty enforcement)
    const home = game.home_team_id;
    const all: { evs: L[]; meta: L }[] = [
      { evs, meta: { kind: 'main', playType, possession, main: playMain, related: playRelated, yg: playYg } },
      ...extraChunks,
    ];
    report.playIds = [];
    report.branches = [];
    let lastState: L | null = null;
    all.forEach((c, ci) => {
      const id = plays.length + 1;
      const nextC = all[ci + 1];
      let d: number;
      let a: string;
      if (nextC?.meta.kind === 'continuation') {
        d = 0;
        a = 'running';
      } else if (nextC?.meta.kind === 'penalty') {
        d = lastSecond ? duration - 1 : duration;
        a = lastSecond || after === 'running' ? 'stopped' : after;
      } else if (c.meta.kind === 'penalty') {
        d = lastSecond ? 1 : 0;
        a = lastSecond || after === 'expired' ? 'expired' : 'stopped';
      } else {
        d = duration;
        a = after;
      }
      let cdn = dn;
      let cpo = po;
      if (ci > 0) {
        if (c.meta.kind === 'continuation' || c.meta.drive === 'none') {
          cdn = null;
          cpo = null;
          driveTeam = null;
        } else if (c.meta.drive === 'same') {
          playOrder++;
          cdn = driveNumber;
          cpo = playOrder;
        } else {
          if (driveTeam !== c.meta.possession) {
            driveNumber++;
            driveTeam = c.meta.possession;
            playOrder = 0;
          }
          playOrder++;
          cdn = driveNumber;
          cpo = playOrder;
        }
      }
      const t = c.meta.playType;
      plays.push({
        game_id: game.game_id,
        play_id: id,
        drive_number: cdn,
        play_order: cpo,
        play_type: t,
        play_duration_seconds: d,
        clock_run_stop_after_play: a,
        possession_team_id: c.meta.possession,
        main_player_id: c.meta.main,
        related_player_id: c.meta.related,
        related_player_team_id: teamOf(c.meta.related),
        yard_gain:
          ['rush', 'pass', 'interception', 'fumble', 'penalty'].includes(t) || (t === 'fieldGoal' && c.meta.yg !== null)
            ? c.meta.yg
            : null,
        _fieldGoalDistance: ci === 0 ? fgDistance : undefined,
      });
      c.evs.forEach((e, i) => {
        events.push({
          game_id: game.game_id,
          play_id: id,
          event_id: ++eventId,
          event_order: i + 1,
          event_name: e.name,
          is_play_start: i === 0,
          is_play_end: i === c.evs.length - 1,
          possession_team_id: e.team,
          main_player_id: e.main,
          related_player_id: e.related,
          related_player_team_id: teamOf(e.related),
          event_yards: e.yg,
          event_details: e.det,
          is_recorded: e.rec,
        });
      });
      let st: L;
      if (ci === 0) {
        st = {
          game_id: game.game_id,
          play_id: id,
          game_state_sequence: id,
          home_team_id: home,
          away_team_id: game.away_team_id,
          possession_team_id: possession,
          home_score: startScore[home],
          away_score: startScore[game.away_team_id],
          home_timeouts: startTimeouts[idx(home)],
          away_timeouts: startTimeouts[idx(game.away_team_id)],
          down,
          yards_to_down: toGo,
          yards_to_goal: ytg,
          period: periodName(period),
          clock_seconds_remaining: clockSec,
          clock_run_stop_status: clockSec === 0 ? 'expired' : prevAfter === 'running' ? 'running' : 'stopped',
        };
      } else if (c.meta.kind === 'continuation') {
        st = { ...lastState!, play_id: id, game_state_sequence: id };
      } else {
        const df = c.meta.downFrom;
        let pd: number | null = null;
        let pt: number | null = null;
        if (df.kick || (down !== null && !df.sameTeam)) {
          pd = 1;
          pt = Math.min(10, c.meta.ytg);
        } else if (down !== null) {
          if (df.gained >= df.toGo) {
            pd = 1;
            pt = Math.min(10, c.meta.ytg);
          } else {
            pd = Math.min(4, df.down + 1);
            pt = df.toGo - df.gained;
          }
        }
        const remain = clockSec - duration + (lastSecond ? 1 : 0);
        st = {
          ...lastState!,
          play_id: id,
          game_state_sequence: id,
          possession_team_id: c.meta.possession,
          down: pd,
          yards_to_down: pt,
          yards_to_goal: c.meta.ytg,
          clock_seconds_remaining: remain,
          clock_run_stop_status: remain === 0 ? 'expired' : 'stopped',
        };
      }
      delete st._endTeam;
      delete st._endYtg;
      if (ci === all.length - 1) {
        st._endTeam = endTeam;
        st._endYtg = endYtg;
      }
      states.push(st);
      lastState = st;
      report.playIds ??= [];
      report.branches ??= [];
      report.playIds.push(id);
      report.branches.push(`${t}: ${c.evs.map(e => (e.rec ? '' : '~') + e.name).join(' > ')}`);
    });
    report.playType = all[0].meta.playType;
    report.branch = evs.map(e => e.name).join(' > ');
    prevAfter = after === 'expired' ? 'stopped' : after;

    // The score has changed before the first Clock Play. Timeout markers own subsequent timeout decrements.
    const resultingTimeouts = rows
      .concat(clockOnly.flatMap(segment => segment.rows))
      .filter(row => row.type === 'timeouts')
      .at(-1)?.timeouts;
    applySegment();
    timeouts = startTimeouts;
    if (closesPeriod) {
      const tied = score[home] === score[game.away_team_id];
      const names: Exclude<ClockEventName, 'timeout'>[] =
        period === 2
          ? ['endOfHalf', 'halftime']
          : period < 4
            ? ['endOfQuarter']
            : period === 4
              ? tied
                ? ['endOfRegulation']
                : ['endOfRegulation', 'endOfGame']
              : ['endOfOvertime', 'endOfGame'];
      markers.push({ names, ending: left });
    }
    let clock = endOfAction;
    let status = after;
    for (const marker of markers) {
      const name = marker.names[0];
      const stoppage = name === 'timeout' || name === 'twoMinuteWarning';
      const elapsed = clock - marker.ending;
      if (
        elapsed < 0 ||
        (elapsed > 0 && status !== 'running') ||
        (stoppage && marker.ending <= 0) ||
        (name === 'timeout' &&
          (period === 2 || period >= 4) &&
          status === 'running' &&
          (clock === 120 || (clock > 120 && marker.ending <= 120)))
      )
        checkClockSource(lines, `Cannot place ${name} on the observed Clock`);
      const id = plays.length + 1;
      const candidate = nextAction?.rows[0];
      const nextScrimmage =
        candidate &&
        tTeam[candidate.t] === endTeam &&
        !candidate.awaitingAfterTouchdown &&
        candidate.awaitingKickoff === undefined &&
        Number.isInteger(candidate.down) &&
        candidate.down >= 1 &&
        candidate.down <= 4 &&
        Number.isInteger(candidate.toGo) &&
        candidate.toGo > 0;
      const pendingFreeKick =
        ['extraPoint', 'twoPointConversion'].includes(playType) ||
        curEvs.some(event => event.rec && ['fieldGoalGood', 'safety'].includes(event.name));
      const inDrive = (stoppage || name === 'endOfQuarter') && !pendingFreeKick && driveTeam === endTeam;
      const nextStatus = marker.ending === 0 ? 'expired' : 'stopped';
      plays.push({
        game_id: game.game_id,
        play_id: id,
        play_type: 'clock',
        drive_number: inDrive ? driveNumber : null,
        play_order: inDrive ? ++playOrder : null,
        play_duration_seconds: elapsed,
        clock_run_stop_after_play: nextStatus,
        possession_team_id: endTeam,
        main_player_id: null,
        related_player_id: null,
        related_player_team_id: null,
        yard_gain: null,
      });
      states.push({
        game_id: game.game_id,
        play_id: id,
        game_state_sequence: id,
        home_team_id: home,
        away_team_id: game.away_team_id,
        possession_team_id: endTeam,
        home_score: score[home],
        away_score: score[game.away_team_id],
        home_timeouts: timeouts[idx(home)],
        away_timeouts: timeouts[idx(game.away_team_id)],
        down: nextScrimmage ? candidate.down : null,
        yards_to_down: nextScrimmage ? candidate.toGo : null,
        yards_to_goal: nextScrimmage ? 100 - candidate.scrimmage : (endYtg ?? ytg),
        period: periodName(period),
        clock_seconds_remaining: clock,
        clock_run_stop_status: status,
        _endTeam: endTeam,
        _endYtg: endYtg,
      });
      for (const [offset, eventName] of marker.names.entries()) {
        events.push({
          game_id: game.game_id,
          play_id: id,
          event_id: ++eventId,
          event_order: offset + 1,
          event_name: eventName,
          is_play_start: offset === 0,
          is_play_end: offset === marker.names.length - 1,
          possession_team_id: endTeam,
          main_player_id: null,
          related_player_id: null,
          related_player_team_id: null,
          event_yards: null,
          is_recorded: true,
          event_details: marker.callingTeam ? (marker.callingTeam === endTeam ? 'possessionTeam' : 'opponent') : null,
        });
      }
      if (marker.callingTeam) {
        const caller = idx(marker.callingTeam);
        if (timeouts[caller] <= 0 || timeouts[caller] - 1 !== marker.callerTimeoutsLeft)
          checkClockSource(lines, 'Timeout marker disagrees with the calling Team’s remaining timeouts');
        timeouts[caller]--;
      }
      if (!inDrive) driveTeam = null;
      clock = marker.ending;
      status = nextStatus;
      prevAfter = status === 'expired' ? 'stopped' : status;
      report.playIds.push(id);
      report.branches.push(`clock: ${marker.names.join(' > ')}`);
    }
    if (samePeriodNext && markers.length && left !== clock)
      checkClockSource(lines, 'Next action disagrees with the stopped Clock');
    if (
      markers.some(marker => marker.callingTeam) &&
      resultingTimeouts &&
      timeouts.some((remaining, team) => remaining !== resultingTimeouts[team]) &&
      !clockRows.some(row => row.type === 'overtime')
    )
      checkClockSource(lines, 'Timeout markers disagree with the source timeout balances');
    if (resultingTimeouts && !markers.some(marker => marker.callingTeam)) timeouts = [...resultingTimeouts];
  }

  // Final state 999
  const last = states.at(-1)!;
  states.push({
    game_id: game.game_id,
    play_id: 999,
    game_state_sequence: 999,
    home_team_id: game.home_team_id,
    away_team_id: game.away_team_id,
    possession_team_id: last._endTeam,
    home_score: score[game.home_team_id],
    away_score: score[game.away_team_id],
    home_timeouts: timeouts[idx(game.home_team_id)],
    away_timeouts: timeouts[idx(game.away_team_id)],
    down: null,
    yards_to_down: null,
    yards_to_goal: last._endYtg ?? last.yards_to_goal,
    period: last.period,
    clock_seconds_remaining: finalClock,
    clock_run_stop_status: finalClock > 0 ? 'stopped' : 'expired',
  });
  // Game records carry their League and Season (default 2026 League; Game ID = Scheduled Game ID)
  const LEAGUE = 'DEFAULT';
  const withIdentity = <T extends L>(r: T) => {
    const { game_id, ...rest } = r;
    return { game_id, league_id: LEAGUE, season_id: game.season_id, ...rest };
  };
  return {
    game: {
      game_id: game.game_id,
      league_id: LEAGUE,
      season_id: game.season_id,
      scheduled_game_id: game.game_id,
      week: game.week,
      home_team_id: game.home_team_id,
      away_team_id: game.away_team_id,
    },
    plays: plays.map(withIdentity),
    events: events.map(withIdentity),
    states: states.map(withIdentity),
    reports,
    nonPlay: [...nonPlay].map(([type, v]) => ({ type, ...v })),
    kickoffReceiving,
  };
}
