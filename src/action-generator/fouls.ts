// Fouls, ported from GameSim's penalty table with Clash Foul Names. A Play draws at most one foul. The foul turns a
// generated action into the records of accepting it and, where the action could stand, of declining it; the Play
// Sheet chooses between them.
import type { TeamId } from '../football-entities.ts';
import type { FoulName } from '../penalties.ts';
import type { DepthPosition, Lineup, RatedPlayer } from '../personnel.ts';
import type { Random } from '../random.ts';
import type { ActionEvent, GameStateValues } from '../rulebook/types.ts';
import type { GeneratedAction, Side } from './ball.ts';

/** When a foul can happen: before the snap, or during one part of a Play. */
export type FoulPhase = 'beforeSnap' | 'run' | 'pass' | 'punt' | 'puntReturn' | 'kickoffReturn' | 'fieldGoal';

export interface FoulKind {
  foul: FoulName;
  /** The Team in possession when the foul happens (the returning Team during a return), or its opponent. */
  side: 'offense' | 'defense';
  phases: readonly FoulPhase[];
  perSeason: number;
  yards: number;
  spotFoul?: true;
  tackOn?: true;
  /** Fouler odds by position; empty weighs every Player equally. */
  positions: Partial<Record<DepthPosition, number>>;
}

const ALL_PLAYS: FoulPhase[] = ['kickoffReturn', 'fieldGoal', 'punt', 'puntReturn', 'pass', 'run'];
const RETURNS_AND_SCRIMMAGE: FoulPhase[] = ['kickoffReturn', 'puntReturn', 'pass', 'run'];
const DEFENSE_FRONT = { DL: 0.25, LB: 0.25, S: 0.25, CB: 0.25 };

// GameSim's table in its order. Taunting and the rarer personal fouls map to the Foul Names the legacy translation
// uses. GameSim's Leverage (6 a Season) has no Clash Foul Name and is dropped.
export const FOULS: readonly FoulKind[] = [
  {
    foul: 'holding',
    side: 'offense',
    phases: ALL_PLAYS,
    perSeason: 709,
    yards: 10,
    positions: { OL: 0.83, TE: 0.1, WR: 0.05, RB: 0.02 },
  },
  {
    foul: 'falseStart',
    side: 'offense',
    phases: ['beforeSnap'],
    perSeason: 560,
    yards: 5,
    positions: { OL: 0.92, TE: 0.05, WR: 0.02, RB: 0.01 },
  },
  {
    foul: 'passInterference',
    side: 'defense',
    phases: ['pass'],
    perSeason: 237,
    yards: 0,
    spotFoul: true,
    positions: { CB: 0.6, S: 0.3, LB: 0.1 },
  },
  { foul: 'holding', side: 'defense', phases: ['pass', 'run'], perSeason: 236, yards: 5, positions: DEFENSE_FRONT },
  {
    foul: 'unnecessaryRoughness',
    side: 'defense',
    phases: ALL_PLAYS,
    perSeason: 150,
    yards: 15,
    tackOn: true,
    positions: DEFENSE_FRONT,
  },
  {
    foul: 'unnecessaryRoughness',
    side: 'offense',
    phases: ALL_PLAYS,
    perSeason: 50,
    yards: 15,
    positions: { QB: 0.01, RB: 0.14, WR: 0.3, TE: 0.15, OL: 0.4 },
  },
  {
    foul: 'illegalBlockInTheBack',
    side: 'offense',
    phases: ['puntReturn'],
    perSeason: 184,
    yards: 10,
    positions: { DL: 0.4, S: 0.6 },
  },
  {
    foul: 'neutralZoneInfraction',
    side: 'defense',
    phases: ['beforeSnap'],
    perSeason: 143,
    yards: 5,
    positions: { DL: 0.85, LB: 0.15 },
  },
  {
    foul: 'offsides',
    side: 'defense',
    phases: ['fieldGoal', 'punt', 'pass', 'run'],
    perSeason: 143,
    yards: 5,
    positions: { DL: 0.85, LB: 0.15 },
  },
  {
    foul: 'roughingThePasser',
    side: 'defense',
    phases: ['pass'],
    perSeason: 114,
    yards: 15,
    tackOn: true,
    positions: { DL: 0.7, LB: 0.24, S: 0.04, CB: 0.02 },
  },
  {
    foul: 'faceMask',
    side: 'defense',
    phases: RETURNS_AND_SCRIMMAGE,
    perSeason: 80,
    yards: 15,
    tackOn: true,
    positions: { LB: 0.6, DL: 0.2, S: 0.1, CB: 0.1 },
  },
  {
    foul: 'faceMask',
    side: 'offense',
    phases: RETURNS_AND_SCRIMMAGE,
    perSeason: 8,
    yards: 15,
    tackOn: true,
    positions: { RB: 0.3, WR: 0.3, OL: 0.25, TE: 0.15 },
  },
  {
    foul: 'passInterference',
    side: 'offense',
    phases: ['pass'],
    perSeason: 83,
    yards: 10,
    positions: { WR: 0.82, TE: 0.16, RB: 0.02 },
  },
  { foul: 'illegalUseOfHands', side: 'defense', phases: ['pass', 'run'], perSeason: 36, yards: 5, positions: {} },
  {
    foul: 'illegalUseOfHands',
    side: 'offense',
    phases: ['pass', 'run'],
    perSeason: 35,
    yards: 10,
    positions: { RB: 0.1, WR: 0.3, OL: 0.5, TE: 0.1 },
  },
  { foul: 'unsportsmanlikeConduct', side: 'defense', phases: ['beforeSnap'], perSeason: 27, yards: 15, positions: {} },
  { foul: 'unsportsmanlikeConduct', side: 'offense', phases: ['beforeSnap'], perSeason: 26, yards: 15, positions: {} },
  {
    foul: 'illegalMotion',
    side: 'offense',
    phases: ['beforeSnap'],
    perSeason: 43,
    yards: 5,
    positions: { RB: 0.2, WR: 0.6, TE: 0.2 },
  },
  {
    foul: 'illegalContact',
    side: 'defense',
    phases: ['pass'],
    perSeason: 43,
    yards: 5,
    positions: { LB: 0.1, S: 0.1, CB: 0.8 },
  },
  {
    foul: 'tooManyMenOnField',
    side: 'defense',
    phases: ['pass', 'run', 'fieldGoal'],
    perSeason: 42,
    yards: 5,
    positions: {},
  },
  {
    foul: 'tooManyMenOnField',
    side: 'offense',
    phases: ['pass', 'run', 'fieldGoal'],
    perSeason: 6,
    yards: 5,
    positions: {},
  },
  {
    foul: 'neutralZoneInfraction',
    side: 'defense',
    phases: ['beforeSnap'],
    perSeason: 40,
    yards: 5,
    positions: { DL: 1 },
  },
  {
    foul: 'unsportsmanlikeConduct',
    side: 'offense',
    phases: ['kickoffReturn', 'fieldGoal', 'puntReturn', 'pass', 'run'],
    perSeason: 12,
    yards: 15,
    tackOn: true,
    positions: {},
  },
  {
    foul: 'unsportsmanlikeConduct',
    side: 'defense',
    phases: ['kickoffReturn', 'fieldGoal', 'puntReturn', 'pass', 'run'],
    perSeason: 11,
    yards: 15,
    tackOn: true,
    positions: {},
  },
  {
    foul: 'unnecessaryRoughness',
    side: 'defense',
    phases: RETURNS_AND_SCRIMMAGE,
    perSeason: 17,
    yards: 15,
    tackOn: true,
    positions: { S: 0.35, CB: 0.15, LB: 0.4, DL: 0.1 },
  },
  {
    foul: 'ineligibleReceiverDownfield',
    side: 'offense',
    phases: ['pass'],
    perSeason: 16,
    yards: 5,
    positions: { OL: 1 },
  },
  {
    foul: 'unnecessaryRoughness',
    side: 'defense',
    phases: RETURNS_AND_SCRIMMAGE,
    perSeason: 14,
    yards: 15,
    tackOn: true,
    positions: { S: 0.3, CB: 0.1, LB: 0.4, DL: 0.2 },
  },
  { foul: 'illegalBlock', side: 'offense', phases: ['run'], perSeason: 12, yards: 15, positions: { OL: 0.9, TE: 0.1 } },
  {
    foul: 'illegalMotion',
    side: 'offense',
    phases: ['beforeSnap'],
    perSeason: 11,
    yards: 5,
    positions: { RB: 0.2, WR: 0.6, TE: 0.2 },
  },
  {
    foul: 'unnecessaryRoughness',
    side: 'offense',
    phases: RETURNS_AND_SCRIMMAGE,
    perSeason: 5,
    yards: 10,
    positions: { RB: 0.1, WR: 0.3, TE: 0.1, OL: 0.5 },
  },
  {
    foul: 'unnecessaryRoughness',
    side: 'defense',
    phases: RETURNS_AND_SCRIMMAGE,
    perSeason: 4,
    yards: 10,
    tackOn: true,
    positions: { CB: 0.1, S: 0.2, LB: 0.3, DL: 0.4 },
  },
  { foul: 'illegalSubstitution', side: 'offense', phases: ['beforeSnap'], perSeason: 2, yards: 5, positions: {} },
  { foul: 'illegalSubstitution', side: 'defense', phases: ['beforeSnap'], perSeason: 6, yards: 5, positions: {} },
  {
    foul: 'ineligibleKickingPlayerDownfield',
    side: 'offense',
    phases: ['punt'],
    perSeason: 7,
    yards: 5,
    positions: { OL: 1 },
  },
  {
    foul: 'illegalBlock',
    side: 'offense',
    phases: ['run', 'pass'],
    perSeason: 6,
    yards: 15,
    positions: { OL: 0.7, WR: 0.25, TE: 0.05 },
  },
  {
    foul: 'illegalTouching',
    side: 'offense',
    phases: ['pass'],
    perSeason: 4,
    yards: 5,
    positions: { OL: 0.95, WR: 0.05 },
  },
  {
    foul: 'illegalBlock',
    side: 'offense',
    phases: ['pass', 'run'],
    perSeason: 3,
    yards: 15,
    positions: { OL: 0.7, WR: 0.25, TE: 0.05 },
  },
  { foul: 'illegalBlock', side: 'offense', phases: ['pass', 'run'], perSeason: 2, yards: 15, positions: { WR: 1 } },
];

/** GameSim's Season count of each phase, which turns a foul's Season total into a chance per Play. */
const PHASE_PLAYS: Record<FoulPhase, number> = {
  kickoffReturn: 2500,
  punt: 2000,
  puntReturn: 2000,
  fieldGoal: 2000,
  pass: 17500,
  run: 13000,
  beforeSnap: 2000 + 2000 + 17500 + 13000,
};

const chancePerPlay = new Map(
  FOULS.map(kind => [kind, kind.perSeason / kind.phases.reduce((sum, phase) => sum + PHASE_PLAYS[phase], 0)]),
);

export interface Foul {
  kind: FoulKind;
  phase: FoulPhase;
  fouler: RatedPlayer;
  foulingTeam: TeamId;
}

/**
 * Draws the fouls for one phase, at most `most`. `possession` is the Team in possession during the phase (the
 * returning Team during a return); `opponent` the other. Each foul is drawn independently as in GameSim; when more
 * are called than allowed, a random subset is kept.
 */
export function drawFouls(random: Random, phase: FoulPhase, possession: Side, opponent: Side, most = 2): Foul[] {
  const called = FOULS.filter(kind => kind.phases.includes(phase) && random.next() < (chancePerPlay.get(kind) ?? 0));
  const kept: FoulKind[] = [];
  while (called.length > 0 && kept.length < most) kept.push(...called.splice(random.int(0, called.length - 1), 1));
  return kept.map(kind => {
    const side = kind.side === 'offense' ? possession : opponent;
    return { kind, phase, fouler: fouler(random, side.lineup, kind.positions), foulingTeam: side.team };
  });
}

function fouler(random: Random, lineup: Lineup, odds: FoulKind['positions']): RatedPlayer {
  const weighted = [...lineup].filter(([position, players]) => players.length > 0 && (odds[position] ?? 0) > 0);
  if (weighted.length > 0) {
    const [, players] = random.choice(weighted, ([position]) => odds[position] ?? 0);
    return random.choice(players);
  }
  return random.choice([...lineup.values()].flat());
}

/** The records of accepting a foul and, where the action can stand, of declining it. */
export interface FoulOptions {
  foul: Foul;
  accepted: GeneratedAction;
  declined?: GeneratedAction;
}

/** 14-2-1: a distance penalty moves the ball at most half the distance to the offender's goal line. */
function halfDistance(yards: number, offendersGoalDistance: number): number {
  return yards > offendersGoalDistance / 2 ? Math.floor(offendersGoalDistance / 2) : yards;
}

/**
 * The Team in possession before the Event at `index`. Historically every possessionChange hands the ball over, which
 * sets a flag's Team; in effect only a recorded one does, which sets an outcome's Team.
 */
function possessionBefore(
  events: readonly ActionEvent[],
  index: number,
  teams: { start: TeamId; other: TeamId },
  view: 'historical' | 'effective',
): TeamId {
  let team = teams.start;
  for (const event of events.slice(0, index))
    if (event.eventName === 'possessionChange' && (view === 'historical' || event.isRecorded))
      team = team === teams.start ? teams.other : teams.start;
  return team;
}

function outcome(name: string, team: TeamId, details: string | null, yards: number | null): ActionEvent {
  return {
    eventId: 0,
    eventOrder: 0,
    eventName: name,
    isPlayStart: false,
    isPlayEnd: false,
    isRecorded: true,
    eventDetails: details,
    eventYards: yards,
    possessionTeamId: team,
    mainPlayerId: null,
    relatedPlayerId: null,
    relatedPlayerTeamId: null,
  } as ActionEvent;
}

function flag(foul: Foul, team: TeamId, foulSpot: number | null): ActionEvent {
  const own = foul.foulingTeam === team;
  return {
    ...outcome('flag', team, foul.kind.foul, foulSpot),
    mainPlayerId: own ? foul.fouler.player.playerId : null,
    relatedPlayerId: own ? null : foul.fouler.player.playerId,
    relatedPlayerTeamId: own ? null : foul.foulingTeam,
  } as ActionEvent;
}

/** Numbers the Events of one action in order. */
function numbered(events: readonly ActionEvent[]): ActionEvent[] {
  return events.map((event, index) => ({
    ...event,
    eventId: index + 1,
    eventOrder: index + 1,
    isPlayStart: index === 0,
    isPlayEnd: index === events.length - 1,
  }));
}

/** Marks Events cancelled; a Kickoff's kickFirstTouch is always recorded. */
const cancel = (events: readonly ActionEvent[]) =>
  events.map(event => (event.eventName === 'kickFirstTouch' ? event : { ...event, isRecorded: false }));

/** A foul before the snap: one flag and its acceptance, with no Clock time. */
export function beforeSnapOptions(foul: Foul, state: GameStateValues): FoulOptions {
  const team = state.possessionTeamId;
  const byPossession = foul.foulingTeam === team;
  const distance = byPossession ? 100 - state.yardsToGoal : state.yardsToGoal;
  const yards = halfDistance(foul.kind.yards, distance) * (byPossession ? -1 : 1);
  return {
    foul,
    accepted: {
      events: numbered([flag(foul, team, null), outcome('penaltyAccepted', team, 'scrimmage', yards)]),
      elapsedClockSeconds: 0,
    },
  };
}

/** Where the action left the ball: the Team holding it and its Yards To Goal. */
export interface ActionEnd {
  possessionTeamId: TeamId;
  yardsToGoal: number;
  scored: boolean;
}

/**
 * A foul during an action, enforced as GameSim does: a personal foul after a gain, or by the kicking Team during a
 * return, is a tack-on from the end of the action; defensive pass interference is a spot foul; a foul by the
 * returning Team takes back the return after the foul; any other foul is enforced from the previous spot and cancels
 * the action.
 */
export function duringPlayOptions(input: {
  foul: Foul;
  action: GeneratedAction;
  state: GameStateValues;
  end: ActionEnd;
  random: Random;
}): FoulOptions {
  const { foul, action, state, end, random } = input;
  const events = action.events;
  const start = state.possessionTeamId;
  const other = start === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
  const returning = foul.phase === 'kickoffReturn' || foul.phase === 'puntReturn';
  const sameTeam = end.possessionTeamId === start;
  const gain = sameTeam ? state.yardsToGoal - end.yardsToGoal : 0;
  const incomplete = events.some(event => event.eventName === 'passIncomplete');
  const byPossession = (team: TeamId) => foul.foulingTeam === team;
  const teams = { start, other };
  const holder = possessionBefore(events, events.length, teams, 'effective');
  const declined = (at: number): GeneratedAction => {
    const withFlag = [
      ...events.slice(0, at),
      flag(foul, possessionBefore(events, at, teams, 'historical'), null),
      ...events.slice(at),
    ];
    return { ...action, events: numbered([...withFlag, outcome('penaltyDeclined', holder, null, null)]) };
  };
  // A foul during the down is flagged right after the snap, before any change of possession.
  const flagAt = 1;

  // Tack-on from the end of an action that stands.
  const tackOn = (foul.kind.tackOn && gain > 0 && !incomplete) || (returning && foul.kind.side === 'defense');
  if (tackOn && !end.scored) {
    const distance = byPossession(holder) ? 100 - end.yardsToGoal : end.yardsToGoal;
    const yards = halfDistance(foul.kind.yards, distance) * (byPossession(holder) ? -1 : 1);
    const withFlag = [...events, flag(foul, possessionBefore(events, events.length, teams, 'historical'), null)];
    return {
      foul,
      accepted: { ...action, events: numbered([...withFlag, outcome('penaltyAccepted', holder, 'tackOn', yards)]) },
      declined: { ...action, events: numbered([...withFlag, outcome('penaltyDeclined', holder, null, null)]) },
    };
  }

  // A foul by the returning Team: the kick stands and the return after the foul is taken back.
  const returnIndex = events.findIndex(
    event => event.eventName === 'kickoffReturn' || event.eventName === 'puntReturn',
  );
  if (returning && returnIndex > 0) {
    const returner = possessionBefore(events, returnIndex, teams, 'historical');
    const returnYards = Number(events[returnIndex]?.eventYards ?? 0);
    const caught = end.yardsToGoal + (end.possessionTeamId === returner ? returnYards : 0);
    const foulYardsToGoal = Math.max(1, Math.min(99, caught - random.int(0, Math.max(0, returnYards))));
    const startForReturner = returner === start ? state.yardsToGoal : 100 - state.yardsToGoal;
    const yards = -halfDistance(foul.kind.yards, 100 - foulYardsToGoal);
    const kept = events.slice(0, returnIndex);
    const accepted = [
      ...kept,
      flag(foul, returner, startForReturner - foulYardsToGoal),
      ...cancel(events.slice(returnIndex)),
      outcome('penaltyAccepted', returner, 'spotFoul', yards),
    ];
    return { foul, accepted: { ...action, events: numbered(accepted) }, declined: declined(returnIndex) };
  }

  // Defensive pass interference: first down at the spot of the foul, never inside the 1 (8-6-1(b)).
  if (foul.kind.spotFoul && !byPossession(start)) {
    const downfield = Math.min(state.yardsToGoal - 1, random.int(0, Math.max(0, gain > 0 ? gain : random.int(5, 20))));
    const accepted = [
      ...cancel(events.slice(0, flagAt)),
      flag(foul, start, downfield),
      ...cancel(events.slice(flagAt)),
      outcome('penaltyAccepted', start, 'spotFoul', 0),
    ];
    return { foul, accepted: { ...action, events: numbered(accepted) }, declined: declined(flagAt) };
  }

  // Previous-spot enforcement cancels the action.
  const distance = byPossession(start) ? 100 - state.yardsToGoal : state.yardsToGoal;
  const yards = halfDistance(foul.kind.yards, distance) * (byPossession(start) ? -1 : 1);
  const accepted = [
    ...cancel(events.slice(0, flagAt)),
    flag(foul, start, null),
    ...cancel(events.slice(flagAt)),
    outcome('penaltyAccepted', start, 'scrimmage', yards),
  ];
  return { foul, accepted: { ...action, events: numbered(accepted) }, declined: declined(flagAt) };
}

/**
 * Two fouls during one action. By opposing Teams they offset and the Down is replayed (14-3-1). By the same Team, the
 * offended Team may accept either and decline the other, or decline both; at most one is accepted.
 */
export function doubleFoulActions(input: {
  fouls: readonly [Foul, Foul];
  action: GeneratedAction;
  state: GameStateValues;
  end: ActionEnd;
  random: Random;
}): GeneratedAction[] {
  const { fouls, action, state } = input;
  const [first, second] = fouls;
  const start = state.possessionTeamId;
  if (first.foulingTeam !== second.foulingTeam) {
    const events = action.events;
    // Flagged after the snap, or where a return starts so the kick and its first touch come first.
    const returnIndex = events.findIndex(e => e.eventName === 'kickoffReturn' || e.eventName === 'puntReturn');
    const at = first.phase === 'kickoffReturn' || first.phase === 'puntReturn' ? Math.max(1, returnIndex) : 1;
    const other = start === state.homeTeamId ? state.awayTeamId : state.homeTeamId;
    const flagged = possessionBefore(events, at, { start, other }, 'historical');
    const offset = [
      ...cancel(events.slice(0, at)),
      flag(first, flagged, null),
      flag(second, flagged, null),
      ...cancel(events.slice(at)),
      outcome('penaltiesOffset', start, null, null),
    ];
    return [{ ...action, events: numbered(offset) }];
  }
  const options = fouls.map(foul => duringPlayOptions({ ...input, foul }));
  const [one, other] = options as [FoulOptions, FoulOptions];
  const actions = [withDeclined(one.accepted, second), withDeclined(other.accepted, first)];
  if (one.declined) actions.push(withDeclined(one.declined, second));
  return actions;
}

/**
 * Adds a declined foul to a one-flag action: its flag right after the existing flag, and its decline before the final
 * outcome, so a decline precedes any acceptance. An accepted flag is named by its position, since both may fit.
 */
function withDeclined(action: GeneratedAction, foul: Foul): GeneratedAction {
  const events = [...action.events];
  const at = events.findIndex(event => event.eventName === 'flag');
  const existing = events[at] as ActionEvent;
  events.splice(at + 1, 0, flag(foul, existing.possessionTeamId, null));
  const last = events.at(-1) as ActionEvent;
  events.splice(events.length - 1, 0, outcome('penaltyDeclined', last.possessionTeamId, null, null));
  const accepted = last.eventName === 'penaltyAccepted';
  return { ...action, events: numbered(events), ...(accepted ? { acceptedFlagIndex: at } : {}) };
}
