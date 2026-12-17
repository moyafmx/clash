import type { DrawnInjury } from '../action-generator.ts';
import type {
  Event,
  Game,
  GameState,
  Play,
  Player,
  PlayerId,
  PlayerInjury,
  PlayerSidelineStats,
  TeamId,
} from '../football-entities.ts';
import { parseGameState, SNAP_START_EVENTS } from '../football-entities.ts';
import { type GameRecords, gameRecords } from '../game-records.ts';
import { emptyFirstDownCredits, type FirstDownCredits } from '../game-stat-metrics.ts';
import { acceptedFouls } from '../penalties.ts';
import { opposingTeamOf } from '../rulebook/shared.ts';
import type {
  DriveContext,
  GameStateValues,
  OvertimeHistory,
  RulebookAction,
  RulebookInput,
  RulebookResult,
} from '../rulebook/types.ts';
import type { createRulebook } from '../rulebook.ts';

type Rulebook = ReturnType<typeof createRulebook>;
const FOUL_BOOKKEEPING = new Set(['flag', 'penaltyAccepted', 'penaltyDeclined', 'penaltiesOffset']);
type RecordedAction = Pick<RulebookAction, 'events' | 'elapsedClockSeconds' | 'acceptedFlagIndex'>;

/** A Play Call as the recorder needs it: the action, its 22 Players on Field, and the Player it hurt, if any. */
interface RecordedCall extends RecordedAction {
  playersOnField: readonly Pick<Player, 'playerId' | 'teamId'>[];
  injury?: DrawnInjury;
}

interface GameRecorderOptions {
  rulebook: Rulebook;
  game: Game;
  players: readonly Player[];
}

/**
 * Drives the Rulebook through one Game and keeps its records. It supplies Play IDs, Drive context, overtime history,
 * and each Play's Initial Game State, which are the caller's half of the Rulebook contract.
 */
export class GameRecorder {
  // Writable because test/rulebook-game.test.ts swaps in a Rulebook rebuilt from the recorded opening Kickoff.
  rulebook: Rulebook;
  readonly plays: Play[] = [];
  readonly events: Event[] = [];
  readonly states: GameState[] = [];
  readonly #injuries: PlayerInjury[] = [];
  readonly #sideline = new Map<PlayerId, { teamId: TeamId; snaps: number } & FirstDownCredits>();
  #latest: RulebookResult | undefined;
  #next: GameStateValues;
  private readonly game: Game;
  private readonly players: readonly Player[];

  constructor({ rulebook, game, players }: GameRecorderOptions) {
    this.rulebook = rulebook;
    this.game = game;
    this.players = players;
    this.#next = rulebook.openingSetup.initialState;
  }

  /** The latest Rulebook result: what the next action may be and where each choice starts. */
  get latest(): RulebookResult | undefined {
    return this.#latest;
  }

  /** The Game State the next action starts from, before any next-Play setup. */
  get next(): GameStateValues {
    return this.#next;
  }

  get allowedPlayTypes(): ReadonlySet<Play['playType']> {
    return this.latest?.allowedPlayTypes ?? this.rulebook.openingSetup.allowedPlayTypes;
  }

  /** Where an action of this Play Type starts: its next-Play setup, such as a Conversion's spot, or else `next`. */
  startingState(startingPlayType: Play['playType']): GameStateValues {
    return this.latest?.nextPlaySetups?.get(startingPlayType) ?? this.next;
  }

  /**
   * Adjudicates one completed action, naming the accepted flag when two fit its enforcement, and records it: its
   * Plays and Game States, a snap for each Player on Field when the action reached the snap, and its injury.
   */
  playAction(startingPlayType: RulebookInput['startingPlayType'], action: RecordedCall): RulebookResult {
    const initialState = this.startingState(startingPlayType);
    this.#next = initialState;
    const result = this.rulebook.adjudicatePlay(this.input(startingPlayType, action));
    result.plays.forEach((play, offset) => {
      // A continuation copies the action's state; separate enforcement starts where the action ended.
      const enforcement = play.playType === 'penalty' && offset > 0 ? result.enforcementInitialState : undefined;
      this.state((play.playType === 'clock' ? result.clockInitialState : enforcement) ?? initialState, play.playId);
    });
    this.record(result);
    // One stopped by a foul before the snap adds no snap.
    if (result.events.some(event => event.eventOrder === 1 && SNAP_START_EVENTS.has(event.eventName)))
      this.snap(action.playersOnField);
    this.creditFirstDown(initialState, result);
    if (action.injury) this.injure(action.injury, result);
    return result;
  }

  /** The Rulebook's result for an action, without recording it, or the reason the Rulebook rejects it. */
  preview(startingPlayType: RulebookInput['startingPlayType'], action: RecordedAction): RulebookResult | Error {
    try {
      return this.rulebook.adjudicatePlay(this.input(startingPlayType, action));
    } catch (error) {
      if (error instanceof RangeError) return error;
      throw error;
    }
  }

  private input(
    startingPlayType: RulebookInput['startingPlayType'],
    { events, elapsedClockSeconds, acceptedFlagIndex }: RecordedAction,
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

  private snap(players: readonly Pick<Player, 'playerId' | 'teamId'>[]): void {
    for (const { playerId, teamId } of players) this.sidelineOf(playerId, teamId).snaps++;
  }

  /**
   * Credits a Player First Down when the Rulebook's final outcome gives the Team a new series, or a touchdown, that
   * the action earned: to the Player with the rushing attempt, or to the passer and receiver of a completion. A
   * Period ending on the action keeps a first down the action reached. A series a defensive foul gave the Team
   * without the action reaching the line to gain is a Team penalty first down; a replayed down and a Conversion earn
   * none.
   */
  private creditFirstDown(initial: GameStateValues, result: RulebookResult): void {
    const [play] = result.plays;
    if (!play || initial.down === null || play.playType === 'extraPoint' || play.playType === 'twoPointConversion')
      return;
    const team = play.possessionTeamId;
    const moves = result.events.filter(
      event => event.playId === play.playId && event.isRecorded && !FOUL_BOOKKEEPING.has(event.eventName),
    );
    if (moves.some(event => event.eventName === 'possessionChange')) return;
    let credit: { rush: PlayerId } | { pass: PlayerId; receiver: PlayerId } | undefined;
    let gain = 0;
    let touchdown = false;
    moves.forEach((event, index) => {
      const name = event.eventName;
      const sack = name === 'sack' || (name === 'fumble' && moves[index - 1]?.eventName === 'dropback');
      if (name === 'passComplete' && event.mainPlayerId !== null && event.relatedPlayerId !== null) {
        credit = { pass: event.mainPlayerId, receiver: event.relatedPlayerId };
        gain += event.eventYards ?? 0;
      } else if ((name === 'run' || name === 'kneel' || sack) && event.mainPlayerId !== null) {
        credit = { rush: event.mainPlayerId };
        gain += event.eventYards ?? 0;
      } else if (name === 'fumbleRecovered') {
        if (credit) gain += event.eventYards ?? 0;
      } else if (name === 'touchdown' && credit) touchdown = true;
    });
    if (!credit) return;
    const other = (teamId: TeamId) => opposingTeamOf(this.game, teamId);
    const penaltyPlays = new Set<number>(result.plays.filter(p => p.playType === 'penalty').map(p => p.playId));
    // A dead-ball foul flagged on its own Play after the action does not undo the first down.
    const fouls = acceptedFouls(result.events, playId => penaltyPlays.has(playId), other).filter(
      foul => foul.flag.playId === play.playId || foul.accepted.playId === play.playId,
    );
    const final = result.resultingState;
    if (fouls.some(foul => foul.teamId === team) && final.possessionTeamId === team && final.down === initial.down)
      return;
    // The series as the action's own Play leaves it: separate enforcement after it, such as a dead-ball foul's, does
    // not make or undo the action's first down.
    const second = result.plays[1];
    const after = second ? this.states.find(state => state.playId === second.playId) : final;
    const reached = initial.yardsToDown !== null && gain >= initial.yardsToDown;
    const defensiveFoul = fouls.some(foul => foul.teamId !== team);
    const series = after?.possessionTeamId === team && after.down === 1 && (reached || !defensiveFoul);
    // Reaching the line to gain as the Period runs out still earns the first down.
    const periodEnded = result.endingClock !== undefined;
    if (!touchdown && !series && !(periodEnded && reached)) return;
    const fourth = initial.down === 4 ? 1 : 0;
    const add = (playerId: PlayerId, kind: 'rush' | 'pass' | 'receiving') => {
      const stats = this.sidelineOf(playerId, team);
      stats[`${kind}FirstDowns`]++;
      stats[`${kind}FourthDownConversions`] += fourth;
    };
    if ('rush' in credit) add(credit.rush, 'rush');
    else {
      add(credit.pass, 'pass');
      add(credit.receiver, 'receiving');
    }
  }

  private sidelineOf(playerId: PlayerId, teamId: TeamId) {
    const stats = this.#sideline.get(playerId) ?? { teamId, snaps: 0, ...emptyFirstDownCredits() };
    this.#sideline.set(playerId, stats);
    return stats;
  }

  private injure({ playerId, teamId, injuryType, weeksOut }: DrawnInjury, result: RulebookResult): void {
    const recorded = result.events.find(event => event.eventName === 'injury');
    if (!recorded) throw new RangeError(`${this.game.gameId}: the Rulebook did not record ${playerId}'s injury`);
    const { gameId, leagueId, seasonId, week } = this.game;
    this.#injuries.push({
      gameId,
      leagueId,
      seasonId,
      playId: recorded.playId,
      teamId,
      playerId,
      injuryType,
      injuryWeekStart: week,
      injuryWeekEnd: week + weeksOut,
      totalInjuryWeeks: weeksOut,
    });
  }

  /** The running Clock loses `seconds` between Plays without reaching a stop. */
  runClock(seconds: number): void {
    this.#next = { ...this.#next, clockSecondsRemaining: this.#next.clockSecondsRemaining - seconds };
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
    return gameRecords({
      game: this.game,
      players: this.players,
      plays: this.plays,
      events: this.events,
      injuries: this.#injuries,
      sidelineStats: [...this.#sideline]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(
          ([playerId, stats]): PlayerSidelineStats => ({
            gameId: this.game.gameId,
            leagueId: this.game.leagueId,
            seasonId: this.game.seasonId,
            playerId,
            ...stats,
          }),
        ),
      states: complete
        ? [...this.states, parseGameState({ ...this.next, playId: 999, gameStateSequence: 999 })]
        : this.states,
    });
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
    this.#next = result.resultingState;
    this.#latest = result;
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
