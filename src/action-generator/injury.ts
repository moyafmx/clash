// In-game injuries, after GameSim's mechanism: every Player on the field for both Teams draws once per Play with a
// snap or a kick. At most one Player is hurt per Play; he gets an injury type and the Weeks he will be out.
import type { PlayerId, TeamId } from '../football-entities.ts';
import { type InjuryType, injuryTypes } from '../injuries.ts';
import type { PlayersOnField, RatedPlayer } from '../personnel.ts';
import type { Random } from '../random.ts';
import type { ActionEvent } from '../rulebook/types.ts';
import type { GeneratedAction } from './action.ts';

/**
 * Chance that a 26-year-old Player on the field is hurt on one Play. GameSim's 0.002, scaled so a Season averages
 * 4 injuries per Game.
 */
export const INJURY_RATE = 0.00116;
/** Each year of age past 26 multiplies the rate by this, up to age 50; each year under 26 divides it. */
const AGE_FACTOR = 1.03;
/** Half of the hits on these Players are discarded. */
const HALF_RATE_POSITIONS: ReadonlySet<string> = new Set(['QB', 'K', 'P']);

export interface DrawnInjury {
  playerId: PlayerId;
  teamId: TeamId;
  injuryType: InjuryType;
  /** Weeks the Player is out after this Game's Week; a bye Week counts. 0 means he can play next Week. */
  weeksOut: number;
}

const injuryTypeNames = Object.keys(injuryTypes) as InjuryType[];

/** The Player hurt on this Play, if any, with his injury type and Weeks out. */
export function drawInjury(onField: PlayersOnField, random: Random): DrawnInjury | undefined {
  const hits: RatedPlayer[] = [];
  for (const lineup of [onField.offense, onField.defense])
    for (const players of lineup.values())
      for (const rated of players) {
        const { age, detailedPosition } = rated.player;
        const rate = INJURY_RATE * AGE_FACTOR ** (Math.min(age, 50) - 26);
        if (random.chance(rate) && !(HALF_RATE_POSITIONS.has(detailedPosition) && random.chance(0.5))) hits.push(rated);
      }
  if (!hits.length) return undefined;
  const { player } = random.choice(hits);
  const injuryType = random.choice(injuryTypeNames, name => injuryTypes[name].weight);
  // The NFL data's mean Games missed is read as Weeks out. Scaling by uniform(0, 2) keeps that mean and lets a short
  // draw round to 0 Weeks: the Player is hurt but can play next Week.
  const weeksOut = Math.round(2 * random.next() * injuryTypes[injuryType].meanGames);
  return { playerId: player.playerId, teamId: player.teamId, injuryType, weeksOut };
}

/**
 * The action with any injury drawn for it, recorded as its last Event. The hurt Player is the Main Player when his
 * Team has possession before the Event, else the Related Player.
 */
export function withInjury(
  action: GeneratedAction,
  onField: PlayersOnField,
  random: Random,
): GeneratedAction & { injury?: DrawnInjury } {
  const injury = drawInjury(onField, random);
  const last = action.events.at(-1);
  if (!injury || !last) return action;
  const possessionTeamId = last.possessionTeamId;
  const own = injury.teamId === possessionTeamId;
  const event = {
    eventId: action.events.length + 1,
    eventOrder: action.events.length + 1,
    eventName: 'injury',
    isPlayStart: false,
    isPlayEnd: true,
    isRecorded: true,
    eventDetails: injury.injuryType,
    eventYards: null,
    possessionTeamId,
    mainPlayerId: own ? injury.playerId : null,
    relatedPlayerId: own ? null : injury.playerId,
    relatedPlayerTeamId: own ? null : injury.teamId,
  } as ActionEvent;
  const events = [...action.events.map(e => (e === last ? ({ ...e, isPlayEnd: false } as ActionEvent) : e)), event];
  return { ...action, events, injury };
}
