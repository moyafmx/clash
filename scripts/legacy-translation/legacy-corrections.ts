// Case-by-case edits to the legacy Games before translation. The legacy Games are synthetic test data; where one
// disagrees with the NFLRB or cannot be represented in Clash, it is edited here, as little as possible, so that its
// translation conforms. Each correction checks the rows it expects and fails loudly if they are not there.
import type { LegacyRow as L } from './translate-game.ts';

const seconds = (clock: number) => Math.ceil(clock * 60 - 1e-9);

/** Index of each row's Period, from the legacy `quarter` rows. */
function quarters(pbp: L[]): number[] {
  let q = 1;
  return pbp.map(r => {
    if (r.type === 'quarter') q = r.quarter;
    return q;
  });
}

/** The rows of the Play whose `clock` row is at this Period and second: [start, end). */
function play(pbp: L[], quarter: number, second: number, expect: (clockRow: L) => boolean): [number, number] {
  const q = quarters(pbp);
  const starts = pbp
    .map((_, i) => i)
    .filter(i => pbp[i].type === 'clock' && q[i] === quarter && seconds(pbp[i].clock) === second && expect(pbp[i]));
  if (starts.length !== 1) throw new Error(`legacy correction: ${starts.length} Plays at Q${quarter} ${second}s`);
  const start = starts[0] as number;
  let end = start + 1;
  while (end < pbp.length && !['clock', 'quarter', 'gameOver'].includes(pbp[end].type)) end++;
  return [start, end];
}

function only(pbp: L[], [start, end]: [number, number], type: string, expect: (r: L) => boolean = () => true): L {
  const rows = pbp.slice(start, end).filter(r => r.type === type && expect(r));
  if (rows.length !== 1) throw new Error(`legacy correction: ${rows.length} ${type} rows`);
  return rows[0];
}

function remove(pbp: L[], [start, end]: [number, number], drop: (r: L) => boolean): number {
  let removed = 0;
  for (let i = end - 1; i >= start; i--)
    if (drop(pbp[i])) {
      pbp.splice(i, 1);
      removed++;
    }
  return end - removed;
}

/** NFLRB 14-1: an accepted offensive foul during a third-down action repeats third down. */
function repeatThirdDown(pbp: L[], quarter: number, second: number) {
  const [start] = play(pbp, quarter, second, r => r.down === 4);
  pbp[start].down = 3;
  return `Q${quarter} ${second}s: down 4 → 3 after an accepted offensive foul on third down (NFLRB 14-1)`;
}

/** NFLRB 4-8-2(c): no Try after a touchdown as time expires in the fourth period when it cannot change the result. */
function omitTry(pbp: L[]) {
  const start = pbp.findIndex(r => r.type === 'clock' && r.awaitingAfterTouchdown && r.clock === 0);
  const end = pbp.findIndex(r => r.type === 'gameOver');
  if (start < 0 || end < start) throw new Error('legacy correction: no final Try');
  pbp.splice(start, end - start);
  return 'Final Try removed: it could not change the result (NFLRB 4-8-2(c))';
}

/** Offsetting fouls with no recorded fouls during a punt return: the fouls are removed and the return is zero, so the
 * receivers start where the legacy Game put them, at the end of the kick. */
function dropUnrecordedOffsettingFouls(pbp: L[], quarter: number, second: number) {
  const rows = play(pbp, quarter, second, r => r.down === 4);
  only(pbp, rows, 'penaltyCount', r => r.offsetStatus === 'offset');
  only(pbp, rows, 'puntReturn').yds = 0;
  remove(
    pbp,
    rows,
    r => r.type === 'flag' || r.type === 'penaltyCount' || (r.type === 'stat' && /^pr(Yds|Lng)?$/.test(r.s)),
  );
  return `Q${quarter} ${second}s: unrecorded offsetting fouls removed; punt return set to 0 (receivers keep the spot)`;
}

/** Clash cancels only tackle or out-of-bounds return endings: a return touchdown cancelled by a spot foul ends one
 * yard short instead. Everything after the foul is cancelled either way. */
function shortenCancelledReturnTouchdown(pbp: L[], quarter: number, second: number) {
  const rows = play(pbp, quarter, second, r => r.down === 4);
  only(pbp, rows, 'penalty', r => r.decision === 'accept' && r.spotFoul);
  const ret = only(pbp, rows, 'puntReturn', r => r.td);
  ret.td = false;
  ret.yds -= 1;
  ret.totalPrTD -= 1;
  return `Q${quarter} ${second}s: return touchdown cancelled by a spot foul now ends 1 yard short`;
}

/** NFLRB 4-8-2: at the end of the half an accepted foul with no extension is moot; it is recorded as declined. */
function declineAtHalf(pbp: L[], second: number, expect: (r: L) => boolean) {
  const rows = play(pbp, 2, second, expect);
  only(pbp, rows, 'penalty', r => r.decision === 'accept').decision = 'decline';
  return `Q2 ${second}s: foul on the last Play of the half declined (moot; no extension)`;
}

/** Clash supports no Play after the last timed down of a Period. The Play with the accepted foul moves to the start of
 * the next Period (the previous Play runs out the clock), and the Play it displaces starts one second later. */
function startNextPeriod(pbp: L[], quarter: number, second: number, expect: (r: L) => boolean) {
  const [start, end] = play(pbp, quarter, second, expect);
  if (pbp[end]?.type !== 'quarter' || pbp[end + 1]?.type !== 'clock' || pbp[end + 1].clock !== 15)
    throw new Error('legacy correction: the Play is not the last of its Period');
  const moved = pbp.splice(start, end - start);
  for (const r of moved) if ('clock' in r) r.clock = 15;
  const quarterRow = start;
  let next = quarterRow + 2;
  while (next < pbp.length && !['clock', 'quarter', 'gameOver'].includes(pbp[next].type)) next++;
  for (let i = quarterRow + 1; i < next; i++) if ('clock' in pbp[i]) pbp[i].clock = 15 - 1 / 60;
  pbp.splice(quarterRow + 1, 0, ...moved);
  return `Q${quarter} ${second}s: Play with an accepted foul moved to the start of Q${quarter + 1} (no untimed down)`;
}

const corrections: Record<string, (pbp: L[]) => string[]> = {
  '003': pbp => {
    // NFLRB 14: a defensive foul before the completion is enforced from the previous spot with a first down, which
    // also avoids a tack-on after a failed fourth down. The next pass gains the 4 yards the enforcement no longer does.
    const rows = play(pbp, 4, 45, r => r.down === 4 && r.scrimmage === 57);
    const pen = only(pbp, rows, 'penalty', r => r.tackOn && r.decision === 'accept');
    Object.assign(pen, { tackOn: false, spotFoul: false, scrimmageAfter: 72 });
    const next = play(pbp, 4, 38, r => r.down === 1 && r.scrimmage === 76);
    pbp[next[0]].scrimmage = 72;
    only(pbp, next, 'passComplete').yds = 20;
    for (const r of pbp.slice(...next)) if (r.type === 'stat' && /^(pss|rec)Yds$/.test(r.s)) r.amt += 4;
    return ['Q4 45s: defensive foul enforced from the previous spot; next pass 16 → 20 yds to keep the spot'];
  },
  '033': pbp => [startNextPeriod(pbp, 1, 1, r => r.down === 4)],
  '035': pbp => [omitTry(pbp)],
  '045': pbp => [dropUnrecordedOffsettingFouls(pbp, 4, 896)],
  '051': pbp => [startNextPeriod(pbp, 1, 8, r => r.down === 4)],
  '064': pbp => [omitTry(pbp)],
  '067': pbp => [dropUnrecordedOffsettingFouls(pbp, 4, 650)],
  '071': pbp => [dropUnrecordedOffsettingFouls(pbp, 3, 752)],
  '089': pbp => [repeatThirdDown(pbp, 1, 457)],
  '090': pbp => {
    // NFLRB 6-1-1: the kickoff after a Field Goal is from the kicking Team's 35, not its 50. Legacy kickoff yards
    // give the landing spot from the receivers' goal line, so the kick still lands at their 8.
    const q = quarters(pbp);
    const i = pbp.findIndex(
      (r, k) => q[k] === 2 && r.type === 'clock' && r.awaitingKickoff === 0 && r.scrimmage === 50,
    );
    const kick = pbp.slice(i).find(r => r.type === 'kickoff');
    if (i < 0 || kick?.yds !== 8) throw new Error('legacy correction: Game 090 kickoff not found');
    pbp[i].scrimmage = 35;
    return ['Q2: kickoff after the Field Goal moved from the 50 to the 35 (NFLRB 6-1-1)'];
  },
  '109': pbp => [shortenCancelledReturnTouchdown(pbp, 2, 45)],
  '122': pbp => [shortenCancelledReturnTouchdown(pbp, 3, 302), shortenCancelledReturnTouchdown(pbp, 4, 177)],
  '124': pbp => [shortenCancelledReturnTouchdown(pbp, 3, 728)],
  '130': pbp => [declineAtHalf(pbp, 6, r => r.down === 4)],
  '136': pbp => [repeatThirdDown(pbp, 2, 497), shortenCancelledReturnTouchdown(pbp, 2, 715)],
  '141': pbp => [repeatThirdDown(pbp, 2, 616)],
  '146': pbp => [repeatThirdDown(pbp, 2, 26)],
  '160': pbp => [repeatThirdDown(pbp, 2, 11)],
  '176': pbp => [repeatThirdDown(pbp, 4, 482)],
  '188': pbp => [startNextPeriod(pbp, 3, 1, r => r.down === 2)],
  '190': pbp => [startNextPeriod(pbp, 3, 1, r => r.down === 3)],
  '193': pbp => [declineAtHalf(pbp, 2, r => r.awaitingKickoff === 0)],
  '213': pbp => [omitTry(pbp)],
  '225': pbp => {
    // One player has two flags (offside declined, roughing the passer accepted); Clash outcomes do not link to flags,
    // so the records could not show which was accepted. The declined foul changes nothing and is removed.
    const rows = play(pbp, 2, 67, r => r.down === 1 && r.scrimmage === 28);
    only(pbp, rows, 'penalty', r => r.decision === 'decline' && r.penaltyName === 'Offsides');
    only(pbp, rows, 'penaltyCount').count = 1;
    let flags = 0;
    remove(pbp, rows, r => (r.type === 'penalty' && r.decision === 'decline') || (r.type === 'flag' && flags++ === 0));
    return ['Q2 67s: declined offside removed; the same player was also flagged for the accepted foul'];
  },
  '252': pbp => [startNextPeriod(pbp, 3, 2, r => r.down === 4)],
};

/** Applies this Game's corrections to its legacy play-by-play; returns what was changed. */
export function correctLegacy(game: string, legacy: L): string[] {
  return corrections[game]?.(legacy.result.playByPlay) ?? [];
}
