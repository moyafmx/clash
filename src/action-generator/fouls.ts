// Fouls drawn from GameSim's table in foul-table.ts and enforced as GameSim does. A Play draws at most one foul. The foul turns a
// generated action into the records of accepting it and, where the action could stand, of declining it; the Play
// Sheet chooses between them.
import type { TeamId } from '../football-entities.ts';
import type { Lineup, RatedPlayer } from '../personnel.ts';
import type { Random } from '../random.ts';
import { opposingTeamOf } from '../rulebook/shared.ts';
import type { ActionEvent, GameStateValues } from '../rulebook/types.ts';
import { type GeneratedAction, numbered, type Side } from './action.ts';
import { chancePerPlay, FOULS, type FoulEntry, type FoulPhase } from './foul-table.ts';

export const RETURN_PHASES: ReadonlySet<FoulPhase> = new Set(['kickoffReturn', 'puntReturn']);

/** Where a Kickoff or Punt return starts in an action's Events, or -1. */
const returnIndex = (events: readonly ActionEvent[]) =>
  events.findIndex(event => event.eventName === 'kickoffReturn' || event.eventName === 'puntReturn');

export interface Foul {
  entry: FoulEntry;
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
  const called = FOULS.filter(entry => entry.phases.includes(phase) && random.next() < (chancePerPlay.get(entry) ?? 0));
  const kept: FoulEntry[] = [];
  while (called.length > 0 && kept.length < most) kept.push(...called.splice(random.int(0, called.length - 1), 1));
  return kept.map(entry => {
    const side = entry.side === 'offense' ? possession : opponent;
    return { entry, phase, fouler: fouler(random, side.lineup, entry.positions), foulingTeam: side.team };
  });
}

function fouler(random: Random, lineup: Lineup, odds: FoulEntry['positions']): RatedPlayer {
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
    ...outcome('flag', team, foul.entry.foul, foulSpot),
    mainPlayerId: own ? foul.fouler.player.playerId : null,
    relatedPlayerId: own ? null : foul.fouler.player.playerId,
    relatedPlayerTeamId: own ? null : foul.foulingTeam,
  };
}

/** Marks Events cancelled; a Kickoff's kickFirstTouch is always recorded. */
const cancel = (events: readonly ActionEvent[]) =>
  events.map(event => (event.eventName === 'kickFirstTouch' ? event : { ...event, isRecorded: false }));

/** A foul before the snap: one flag and its acceptance, with no Clock time. */
export function beforeSnapOptions(foul: Foul, state: GameStateValues): FoulOptions {
  const team = state.possessionTeamId;
  const byPossession = foul.foulingTeam === team;
  const distance = byPossession ? 100 - state.yardsToGoal : state.yardsToGoal;
  const yards = halfDistance(foul.entry.yards, distance) * (byPossession ? -1 : 1);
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
 * return, is a tack-on from the end of the action; a foul by the returning Team takes back the return after the foul;
 * defensive pass interference is a spot foul; any other foul is enforced from the previous spot and cancels the
 * action.
 */
export function duringPlayOptions(input: {
  foul: Foul;
  action: GeneratedAction;
  state: GameStateValues;
  end: ActionEnd;
  random: Random;
}): FoulOptions {
  const { action, state, end } = input;
  const start = state.possessionTeamId;
  const teams = { start, other: opposingTeamOf(state, start) };
  const enforcement: Enforcement = {
    ...input,
    teams,
    holder: possessionBefore(action.events, action.events.length, teams, 'effective'),
    gain: end.possessionTeamId === start ? state.yardsToGoal - end.yardsToGoal : 0,
  };
  return (
    tackOn(enforcement) ??
    returningTeamFoul(enforcement) ??
    passInterferenceSpot(enforcement) ??
    previousSpot(enforcement)
  );
}

/** One foul during an action, with the Teams before it, the Team holding the ball after it, and its gain. */
interface Enforcement {
  foul: Foul;
  action: GeneratedAction;
  state: GameStateValues;
  end: ActionEnd;
  random: Random;
  teams: { start: TeamId; other: TeamId };
  holder: TeamId;
  gain: number;
}

/** A foul during the down is flagged right after the snap, before any change of possession. */
const FLAG_AT = 1;

/** The record of declining the foul, flagged before the Event at `at`. */
function declinedAt({ foul, action, teams, holder }: Enforcement, at: number): GeneratedAction {
  const events = action.events;
  const withFlag = [
    ...events.slice(0, at),
    flag(foul, possessionBefore(events, at, teams, 'historical'), null),
    ...events.slice(at),
  ];
  return { ...action, events: numbered([...withFlag, outcome('penaltyDeclined', holder, null, null)]) };
}

/** Tack-on from the end of an action that stands. */
function tackOn({ foul, action, end, teams, holder, gain }: Enforcement): FoulOptions | undefined {
  const events = action.events;
  const incomplete = events.some(event => event.eventName === 'passIncomplete');
  const applies =
    (foul.entry.tackOn && gain > 0 && !incomplete) || (RETURN_PHASES.has(foul.phase) && foul.entry.side === 'defense');
  if (!applies || end.scored) return undefined;
  const byHolder = foul.foulingTeam === holder;
  const distance = byHolder ? 100 - end.yardsToGoal : end.yardsToGoal;
  const yards = halfDistance(foul.entry.yards, distance) * (byHolder ? -1 : 1);
  const withFlag = [...events, flag(foul, possessionBefore(events, events.length, teams, 'historical'), null)];
  return {
    foul,
    accepted: { ...action, events: numbered([...withFlag, outcome('penaltyAccepted', holder, 'tackOn', yards)]) },
    declined: { ...action, events: numbered([...withFlag, outcome('penaltyDeclined', holder, null, null)]) },
  };
}

/** A foul by the returning Team: the kick stands and the return after the foul is taken back. */
function returningTeamFoul(enforcement: Enforcement): FoulOptions | undefined {
  const { foul, action, state, end, random, teams } = enforcement;
  const events = action.events;
  const returnAt = returnIndex(events);
  if (!RETURN_PHASES.has(foul.phase) || foul.entry.side !== 'offense' || returnAt <= 0) return undefined;
  const returner = possessionBefore(events, returnAt, teams, 'historical');
  const returnYards = Number(events[returnAt]?.eventYards ?? 0);
  const caught = end.yardsToGoal + (end.possessionTeamId === returner ? returnYards : 0);
  const foulYardsToGoal = Math.max(1, Math.min(99, caught - random.int(0, Math.max(0, returnYards))));
  const startForReturner = returner === teams.start ? state.yardsToGoal : 100 - state.yardsToGoal;
  const yards = -halfDistance(foul.entry.yards, 100 - foulYardsToGoal);
  const kept = events.slice(0, returnAt);
  const accepted = [
    ...kept,
    flag(foul, returner, startForReturner - foulYardsToGoal),
    ...cancel(events.slice(returnAt)),
    outcome('penaltyAccepted', returner, 'spotFoul', yards),
  ];
  return { foul, accepted: { ...action, events: numbered(accepted) }, declined: declinedAt(enforcement, returnAt) };
}

/** Defensive pass interference: first down at the spot of the foul, never inside the 1 (8-6-1(b)). */
function passInterferenceSpot(enforcement: Enforcement): FoulOptions | undefined {
  const { foul, action, state, random, teams, gain } = enforcement;
  if (!foul.entry.spotFoul || foul.foulingTeam === teams.start) return undefined;
  const events = action.events;
  const downfield = Math.min(state.yardsToGoal - 1, random.int(0, Math.max(0, gain > 0 ? gain : random.int(5, 20))));
  const accepted = [
    ...cancel(events.slice(0, FLAG_AT)),
    flag(foul, teams.start, downfield),
    ...cancel(events.slice(FLAG_AT)),
    outcome('penaltyAccepted', teams.start, 'spotFoul', 0),
  ];
  return { foul, accepted: { ...action, events: numbered(accepted) }, declined: declinedAt(enforcement, FLAG_AT) };
}

/** Previous-spot enforcement cancels the action. */
function previousSpot(enforcement: Enforcement): FoulOptions {
  const { foul, action, state, teams } = enforcement;
  const events = action.events;
  const byPossession = foul.foulingTeam === teams.start;
  const distance = byPossession ? 100 - state.yardsToGoal : state.yardsToGoal;
  const yards = halfDistance(foul.entry.yards, distance) * (byPossession ? -1 : 1);
  const accepted = [
    ...cancel(events.slice(0, FLAG_AT)),
    flag(foul, teams.start, null),
    ...cancel(events.slice(FLAG_AT)),
    outcome('penaltyAccepted', teams.start, 'scrimmage', yards),
  ];
  return { foul, accepted: { ...action, events: numbered(accepted) }, declined: declinedAt(enforcement, FLAG_AT) };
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
    const at = RETURN_PHASES.has(first.phase) ? Math.max(1, returnIndex(events)) : 1;
    const other = opposingTeamOf(state, start);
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
