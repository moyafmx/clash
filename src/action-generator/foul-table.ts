// The foul table with Clash Foul Names: which fouls each phase can draw, by which side and position, and how
// often.
import type { FoulName } from '../penalties.ts';
import type { DepthPosition } from '../personnel.ts';

/** When a foul can happen: before the snap, or during one part of a Play. */
export type FoulPhase = 'beforeSnap' | 'run' | 'pass' | 'punt' | 'puntReturn' | 'kickoffReturn' | 'fieldGoal';

export interface FoulEntry {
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

// Taunting and the rarer personal fouls map to Foul Names as the Logical Data Model's Represented NFL Fouls list them.
export const FOULS: readonly FoulEntry[] = [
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

/** The Season count of each phase, which turns a foul's Season total into a chance per Play. */
const PHASE_PLAYS: Record<FoulPhase, number> = {
  kickoffReturn: 2500,
  punt: 2000,
  puntReturn: 2000,
  fieldGoal: 2000,
  pass: 17500,
  run: 13000,
  beforeSnap: 2000 + 2000 + 17500 + 13000,
};

/** Scales each side's Season totals; accepted fouls run below the table once declines and offsets are taken out. */
const SIDE_SCALE: Record<FoulEntry['side'], number> = { offense: 1.15, defense: 1.2 };

/** Each foul's chance on one Play of a phase it can happen in. */
export const chancePerPlay = new Map(
  FOULS.map(entry => [
    entry,
    (SIDE_SCALE[entry.side] * entry.perSeason) / entry.phases.reduce((sum, phase) => sum + PHASE_PLAYS[phase], 0),
  ]),
);
