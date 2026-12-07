import type { Event, Game, GameState, Play, Player, TeamId } from '../football-entities.ts';
import { parseGameState } from '../football-entities.ts';
import type { GameRecords } from '../game-records.ts';
import type {
  ActionEvent,
  DriveContext,
  GameStateValues,
  OvertimeHistory,
  RulebookInput,
  RulebookResult,
} from '../rulebook/types.ts';
import type { createRulebook } from '../rulebook.ts';

export type Rulebook = ReturnType<typeof createRulebook>;

/** An action's Events and Clock time, and with two flags the accepted one's position. */
export interface GeneratedRecord {
  events: readonly ActionEvent[];
  elapsedClockSeconds: number;
  acceptedFlagIndex?: number;
}

export interface GameRecorderOptions {
  rulebook: Rulebook;
  game: Game;
  players: readonly Player[];
  periodSeconds: Readonly<Record<GameState['period'], number>>;
}

/**
 * Drives the Rulebook through one Game and keeps its records. It supplies Play IDs, Drive context, overtime history,
 * and each Play's Initial Game State, which are the caller's half of the Rulebook contract.
 */
export class GameRecorder {
  rulebook: Rulebook;
  readonly plays: Play[] = [];
  readonly events: Event[] = [];
  readonly states: GameState[] = [];
  /** The latest Rulebook result: what the next action may be and where each choice starts. */
  latest: RulebookResult | undefined;
  /** The Game State the next action starts from, before any next-Play setup. */
  next: GameStateValues;
  private readonly game: Game;
  private readonly players: readonly Player[];
  private readonly periodSeconds: Readonly<Record<GameState['period'], number>>;

  constructor({ rulebook, game, players, periodSeconds }: GameRecorderOptions) {
    this.rulebook = rulebook;
    this.game = game;
    this.players = players;
    this.periodSeconds = periodSeconds;
    this.next = rulebook.openingSetup.initialState;
  }

  get allowedPlayTypes(): ReadonlySet<Play['playType']> {
    return this.latest?.allowedPlayTypes ?? this.rulebook.openingSetup.allowedPlayTypes;
  }

  /** Where an action of this Play Type starts: its next-Play setup, such as a Conversion's spot, or else `next`. */
  startingState(startingPlayType: Play['playType']): GameStateValues {
    return this.latest?.nextPlaySetups?.get(startingPlayType) ?? this.next;
  }

  /** Adjudicates one completed action. */
  play(
    startingPlayType: RulebookInput['startingPlayType'],
    events: readonly ActionEvent[],
    elapsedClockSeconds: number,
  ): RulebookResult {
    return this.playAction(startingPlayType, { events, elapsedClockSeconds });
  }

  /** Adjudicates one completed action, naming the accepted flag when two fit its enforcement. */
  playAction(
    startingPlayType: RulebookInput['startingPlayType'],
    { events, elapsedClockSeconds, acceptedFlagIndex }: GeneratedRecord,
  ): RulebookResult {
    const initialState = this.startingState(startingPlayType);
    this.next = initialState;
    const result = this.rulebook.adjudicatePlay(
      this.input(startingPlayType, events, elapsedClockSeconds, acceptedFlagIndex),
    );
    result.plays.forEach((play, offset) => {
      // A continuation copies the action's state; separate enforcement starts where the action ended.
      const enforcement = play.playType === 'penalty' && offset > 0 ? result.enforcementInitialState : undefined;
      this.state((play.playType === 'clock' ? result.clockInitialState : enforcement) ?? initialState, play.playId);
    });
    this.record(result);
    return result;
  }

  /** The Rulebook's result for an action, without recording it, or the reason the Rulebook rejects it. */
  preview(
    startingPlayType: RulebookInput['startingPlayType'],
    { events, elapsedClockSeconds, acceptedFlagIndex }: GeneratedRecord,
  ): RulebookResult | Error {
    try {
      return this.rulebook.adjudicatePlay(this.input(startingPlayType, events, elapsedClockSeconds, acceptedFlagIndex));
    } catch (error) {
      if (error instanceof RangeError) return error;
      throw error;
    }
  }

  private input(
    startingPlayType: RulebookInput['startingPlayType'],
    events: readonly ActionEvent[],
    elapsedClockSeconds: number,
    acceptedFlagIndex?: number,
  ): RulebookInput {
    return {
      ...(acceptedFlagIndex === undefined ? {} : { acceptedFlagIndex }),
      initialState: this.startingState(startingPlayType),
      events,
      lastUsedPlayId: this.plays.length,
      startingPlayType,
      elapsedClockSeconds,
      driveContext: this.driveContext(),
      overtimeHistory: this.overtimeHistory(),
    } as RulebookInput;
  }

  /** The running Clock reaches 2:00 between Plays. */
  warn(): RulebookResult {
    return this.clock({ kind: 'warning', nextPlaySetups: this.latest?.nextPlaySetups });
  }

  timeout(callingTeamId: TeamId): RulebookResult {
    return this.clock({
      kind: 'timeout',
      callingTeamId,
      elapsedClockSeconds: 0,
      nextPlaySetups: this.latest?.nextPlaySetups,
    });
  }

  /** The running Clock expires between Plays. */
  expirePeriod(): RulebookResult {
    return this.clock({ kind: 'periodEnd' });
  }

  /** The records so far, with the final Game State once End of Game is recorded. */
  finish(): GameRecords {
    const complete = this.events.at(-1)?.eventName === 'endOfGame';
    return {
      game: this.game,
      players: this.players,
      plays: this.plays,
      events: this.events,
      states: complete
        ? [...this.states, parseGameState({ ...this.next, playId: 999, gameStateSequence: 999 })]
        : this.states,
      periodSeconds: this.periodSeconds,
      isComplete: complete,
      kickoffReceivingTeamIds: new Map(
        this.plays.filter(play => play.playType === 'kickoff').map(play => [play.playId, play.possessionTeamId]),
      ),
    };
  }

  private clock(
    input:
      | { kind: 'periodEnd' }
      | { kind: 'warning'; nextPlaySetups: RulebookResult['nextPlaySetups'] }
      | {
          kind: 'timeout';
          callingTeamId: TeamId;
          elapsedClockSeconds: number;
          nextPlaySetups: RulebookResult['nextPlaySetups'];
        },
  ): RulebookResult {
    const lastUsedPlayId = this.plays.length;
    const result = this.rulebook.adjudicateClock({
      ...input,
      state: this.next,
      lastUsedPlayId,
      driveContext: this.driveContext(),
      overtimeHistory: this.overtimeHistory(),
    });
    this.state(this.next, lastUsedPlayId + 1);
    this.record(result);
    return result;
  }

  private record(result: RulebookResult) {
    this.plays.push(...result.plays);
    this.events.push(...result.events);
    this.next = result.resultingState;
    this.latest = result;
  }

  private state(values: GameStateValues, playId: number) {
    this.states.push(parseGameState({ ...values, playId, gameStateSequence: playId }));
  }

  /** A Drive stays active only while its Team keeps the ball with no Transition Play in between. */
  private driveContext(): DriveContext {
    const lastDriveNumber = Math.max(0, ...this.plays.map(play => play.driveNumber ?? 0));
    const last = this.plays.at(-1);
    return last?.driveNumber != null && last.playOrder != null && last.possessionTeamId === this.next.possessionTeamId
      ? { lastDriveNumber, active: { possessionTeamId: last.possessionTeamId, lastPlayOrder: last.playOrder } }
      : { lastDriveNumber };
  }

  private overtimeHistory(): OvertimeHistory {
    const ids = new Set(this.states.filter(state => state.period === 'OT').map(state => state.playId));
    return {
      plays: this.plays.filter(play => ids.has(play.playId)),
      events: this.events.filter(event => ids.has(event.playId)),
    };
  }
}
