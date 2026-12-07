// A stand-in Play Sheet and Action Generator that keep whole Games running until the ported versions replace them.
// It kicks touchbacks, makes every extra point, and otherwise runs the ball.
import type { Play, Player, TeamId } from '../football-entities.ts';
import type { Random } from '../random.ts';
import type { ActionEvent, GameStateValues, RulebookInput } from '../rulebook/types.ts';

export interface PlannedAction {
  startingPlayType: RulebookInput['startingPlayType'];
  events: ActionEvent[];
  elapsedClockSeconds: number;
}

type Step = Pick<ActionEvent, 'eventName' | 'possessionTeamId'> & {
  main?: Player;
  related?: Player;
  eventYards?: number | null;
  eventDetails?: ActionEvent['eventDetails'];
};

function actionEvents(steps: readonly Step[]): ActionEvent[] {
  return steps.map(
    (step, index) =>
      ({
        eventId: index + 1,
        eventOrder: index + 1,
        eventName: step.eventName,
        isPlayStart: index === 0,
        isPlayEnd: index === steps.length - 1,
        isRecorded: true,
        eventDetails: step.eventDetails ?? null,
        eventYards: step.eventYards ?? null,
        possessionTeamId: step.possessionTeamId,
        mainPlayerId: step.main?.playerId ?? null,
        relatedPlayerId: step.related?.playerId ?? null,
        relatedPlayerTeamId: step.related?.teamId ?? null,
      }) as ActionEvent,
  );
}

export function placeholderAction(input: {
  allowedPlayTypes: ReadonlySet<Play['playType']>;
  startingState: (playType: Play['playType']) => GameStateValues;
  rosters: ReadonlyMap<TeamId, readonly Player[]>;
  random: Random;
}): PlannedAction {
  const { allowedPlayTypes, startingState, rosters, random } = input;
  const roster = (team: TeamId) => {
    const players = rosters.get(team);
    if (!players) throw new RangeError(`No roster for ${team}`);
    return players.filter(player => player.injuryStatus === 'healthy');
  };
  const first = (team: TeamId, detailedPositions: readonly Player['detailedPosition'][]) => {
    const player = roster(team).find(candidate => detailedPositions.includes(candidate.detailedPosition));
    if (!player) throw new RangeError(`${team} has no healthy ${detailedPositions.join(' or ')}`);
    return player;
  };
  const holder = (team: TeamId) => roster(team).find(player => player.detailedPosition === 'P') ?? first(team, ['QB']);
  const opponent = (state: GameStateValues) =>
    state.possessionTeamId === state.homeTeamId ? state.awayTeamId : state.homeTeamId;

  if (allowedPlayTypes.has('kickoff')) {
    const state = startingState('kickoff');
    const team = state.possessionTeamId;
    const kicker = first(opponent(state), ['K']);
    return {
      startingPlayType: 'kickoff',
      elapsedClockSeconds: 0,
      events: actionEvents([
        { eventName: 'kickoff', possessionTeamId: team, related: kicker, eventYards: state.yardsToGoal - 100 },
        { eventName: 'kickFirstTouch', possessionTeamId: team, eventDetails: 'landingZone' },
        { eventName: 'touchback', possessionTeamId: team, related: kicker },
      ]),
    };
  }
  if (allowedPlayTypes.has('extraPoint')) {
    const team = startingState('extraPoint').possessionTeamId;
    const kicker = first(team, ['K']);
    return {
      startingPlayType: 'extraPoint',
      elapsedClockSeconds: 0,
      events: actionEvents([
        { eventName: 'snap', possessionTeamId: team, main: holder(team), related: first(team, ['C']) },
        { eventName: 'extraPointKick', possessionTeamId: team, main: kicker },
        { eventName: 'extraPointGood', possessionTeamId: team, main: kicker },
      ]),
    };
  }
  if (!allowedPlayTypes.has('rush'))
    throw new RangeError(`The placeholder cannot choose from ${[...allowedPlayTypes]}`);
  const state = startingState('rush');
  const team = state.possessionTeamId;
  const quarterback = first(team, ['QB']);
  const runner = first(team, ['RB']);
  // Never lose yards into the own end zone: the placeholder has no safety.
  const yards = Math.max(random.int(-2, 12), state.yardsToGoal - 99);
  const touchdown = yards >= state.yardsToGoal;
  const gain = touchdown ? state.yardsToGoal : yards;
  const tackler = random.choice(roster(opponent(state)).filter(player => player.playerUnit === 'defense'));
  return {
    startingPlayType: 'rush',
    elapsedClockSeconds: Math.min(random.int(2, 4) + Math.round(Math.abs(gain) / 10), state.clockSecondsRemaining),
    events: actionEvents([
      { eventName: 'snap', possessionTeamId: team, main: quarterback, related: first(team, ['C']) },
      { eventName: 'handoff', possessionTeamId: team, main: runner, related: quarterback },
      { eventName: 'run', possessionTeamId: team, main: runner, eventYards: gain },
      touchdown
        ? { eventName: 'touchdown', possessionTeamId: team, main: runner }
        : { eventName: 'tackleInbounds', possessionTeamId: team, main: runner, related: tackler },
    ]),
  };
}
