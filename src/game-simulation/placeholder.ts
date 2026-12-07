// A stand-in Play Sheet and Action Generator that keep whole Games running until the ported versions replace them.
// It kicks touchbacks, makes every extra point, and otherwise runs the ball, with real Players on Field.
import type { Play, Player } from '../football-entities.ts';
import { at, type FieldPersonnel, longSnapper, type PlayersOnField } from '../personnel.ts';
import type { Random } from '../random.ts';
import type { ActionEvent, GameStateValues, RulebookInput } from '../rulebook/types.ts';

export interface PlannedAction {
  startingPlayType: RulebookInput['startingPlayType'];
  events: ActionEvent[];
  elapsedClockSeconds: number;
  onField: PlayersOnField;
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
  personnel: FieldPersonnel;
  random: Random;
}): PlannedAction {
  const { allowedPlayTypes, startingState, personnel, random } = input;
  const opponent = (state: GameStateValues) =>
    state.possessionTeamId === state.homeTeamId ? state.awayTeamId : state.homeTeamId;

  if (allowedPlayTypes.has('kickoff')) {
    const state = startingState('kickoff');
    const team = state.possessionTeamId;
    const onField = personnel.fill('kickoff', opponent(state), team, random);
    const kicker = at(onField.offense, 'K').player;
    return {
      startingPlayType: 'kickoff',
      elapsedClockSeconds: 0,
      onField,
      events: actionEvents([
        { eventName: 'kickoff', possessionTeamId: team, related: kicker, eventYards: state.yardsToGoal - 100 },
        { eventName: 'kickFirstTouch', possessionTeamId: team, eventDetails: 'landingZone' },
        { eventName: 'touchback', possessionTeamId: team, related: kicker },
      ]),
    };
  }
  if (allowedPlayTypes.has('extraPoint')) {
    const state = startingState('extraPoint');
    const team = state.possessionTeamId;
    const onField = personnel.fill('fieldGoal', team, opponent(state), random);
    const kicker = at(onField.offense, 'K').player;
    return {
      startingPlayType: 'extraPoint',
      elapsedClockSeconds: 0,
      onField,
      events: actionEvents([
        {
          eventName: 'snap',
          possessionTeamId: team,
          main: at(onField.offense, 'P').player,
          related: longSnapper(onField.offense).player,
        },
        { eventName: 'extraPointKick', possessionTeamId: team, main: kicker },
        { eventName: 'extraPointGood', possessionTeamId: team, main: kicker },
      ]),
    };
  }
  if (!allowedPlayTypes.has('rush'))
    throw new RangeError(`The placeholder cannot choose from ${[...allowedPlayTypes]}`);
  const state = startingState('rush');
  const team = state.possessionTeamId;
  const onField = personnel.fill('normal', team, opponent(state), random);
  const quarterback = at(onField.offense, 'QB').player;
  const runner = at(onField.offense, 'RB').player;
  // Never lose yards into the own end zone: the placeholder has no safety.
  const yards = Math.max(random.int(-2, 12), state.yardsToGoal - 99);
  const touchdown = yards >= state.yardsToGoal;
  const gain = touchdown ? state.yardsToGoal : yards;
  const tackler = random.choice([...onField.defense.values()].flat()).player;
  return {
    startingPlayType: 'rush',
    elapsedClockSeconds: Math.min(random.int(2, 4) + Math.round(Math.abs(gain) / 10), state.clockSecondsRemaining),
    onField,
    events: actionEvents([
      { eventName: 'snap', possessionTeamId: team, main: quarterback, related: longSnapper(onField.offense).player },
      { eventName: 'handoff', possessionTeamId: team, main: runner, related: quarterback },
      { eventName: 'run', possessionTeamId: team, main: runner, eventYards: gain },
      touchdown
        ? { eventName: 'touchdown', possessionTeamId: team, main: runner }
        : { eventName: 'tackleInbounds', possessionTeamId: team, main: runner, related: tackler },
    ]),
  };
}
