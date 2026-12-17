import type { Event, GameState, Play, TeamId } from '../football-entities.ts';

export type GameStateValues = Omit<GameState, 'playId' | 'gameStateSequence'>;

export type ActionEvent = Omit<Event, 'gameId' | 'leagueId' | 'seasonId' | 'playId' | 'eventId' | 'eventName'> & {
  eventId: number;
  eventName: string;
};

export interface DriveContext {
  lastDriveNumber: number;
  active?: { possessionTeamId: TeamId; lastPlayOrder: number };
}

export interface OvertimeHistory {
  plays: readonly Play[];
  events: readonly Event[];
}

export interface RulebookAction {
  initialState: GameStateValues;
  events: readonly ActionEvent[];
  elapsedClockSeconds: number;
  lastUsedPlayId: number;
  /** Recorded Plays and Events from the start of overtime through the preceding Play. */
  overtimeHistory?: OvertimeHistory;
  /** Only when both flags fit the recorded enforcement: the accepted flag's index in the ordered Events. */
  acceptedFlagIndex?: number;
}

export type ScrimmageInput = RulebookAction & {
  startingPlayType: 'rush' | 'pass';
  driveContext: DriveContext;
};

export type ConversionInput = RulebookAction & {
  startingPlayType: 'extraPoint' | 'twoPointConversion';
  driveContext: DriveContext;
};

export type ScrimmageKickInput = RulebookAction & {
  startingPlayType: 'punt' | 'fieldGoal';
  driveContext: DriveContext;
};

export type FreeKickInput = RulebookAction & { startingPlayType: 'kickoff' | 'onsideKick' };

export type RulebookInput = ScrimmageInput | ConversionInput | ScrimmageKickInput | FreeKickInput;

export interface RulebookResult {
  plays: readonly Play[];
  events: readonly Event[];
  resultingState: GameStateValues;
  allowedPlayTypes: ReadonlySet<Play['playType']>;
  nextPlaySetups?: ReadonlyMap<Play['playType'], GameStateValues>;
  clockInitialState?: GameStateValues;
  /** Teams currently eligible to select the Timeout Clock action. */
  timeoutTeams?: ReadonlySet<TeamId>;
  /** The completed action's ending Clock, when a Period boundary gives the next Game State a new Period. */
  endingClock?: Pick<GameState, 'period' | 'clockSecondsRemaining' | 'clockRunStopStatus'>;
  /** A tied regulation offers the opening overtime Kickoff. */
  regulationEnd?: 'complete' | 'tied';
  /**
   * The action earned its offense a Rushing or Passing First Down (NFLRB 3-12, 5-1-1): it scored a touchdown, or reached
   * the line to gain, keeping possession, and the new series stands after any foul. A first down only a defensive foul
   * gives is a Penalty First Down, not this. Absent when not earned.
   */
  firstDown?: true;
  /** The separate enforcement Play's Initial Game State: the end of the action that stands, before enforcement. */
  enforcementInitialState?: GameStateValues;
}

export type RegulationPeriod = Exclude<GameState['period'], 'OT'>;
