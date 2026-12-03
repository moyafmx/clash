import { parseGameState, parsePlay } from '../../src/football-entities.ts';
import { buildPuntPenaltyFixture, buildTwoRushFixture, checkClosingGameFixture } from './game-fixtures.ts';

/** Five seconds of observed running Clock between two Plays. */
export function buildRunningGapFixture() {
  const fixture = buildTwoRushFixture();
  fixture.plays = fixture.plays.map((play, index) =>
    parsePlay({
      ...play,
      clockRunStopAfterPlay: index === 0 ? 'running' : play.clockRunStopAfterPlay,
    }),
  );
  fixture.states = fixture.states.map(state =>
    parseGameState({
      ...state,
      clockSecondsRemaining: state.playId === 1 ? 35 : state.clockSecondsRemaining,
    }),
  );
  checkClosingGameFixture(fixture);
  return fixture;
}

/** The first Period expires between records while its Clock remains running. */
export function buildRunningPeriodExpiryFixture() {
  const fixture = buildTwoRushFixture();
  fixture.plays = fixture.plays.map((play, index) =>
    parsePlay({
      ...play,
      clockRunStopAfterPlay: index === 0 ? 'running' : play.clockRunStopAfterPlay,
    }),
  );
  fixture.states = fixture.states.map(state =>
    parseGameState({
      ...state,
      period: state.playId === 1 ? 'Q1' : 'Q2',
    }),
  );
  checkClosingGameFixture(fixture);
  return fixture;
}

/** A five-second interval after a possession-changing punt. */
export function buildTurnoverGapFixture({ linkedToPunt = false } = {}) {
  const fixture = buildPuntPenaltyFixture({ linkedToPunt });
  fixture.plays = fixture.plays.map((play, index) =>
    parsePlay({
      ...play,
      clockRunStopAfterPlay: index === 0 ? 'running' : play.clockRunStopAfterPlay,
    }),
  );
  fixture.states = fixture.states.map(state =>
    parseGameState({
      ...state,
      clockSecondsRemaining: state.playId === 1 ? 35 : state.clockSecondsRemaining,
    }),
  );
  checkClosingGameFixture(fixture);
  return fixture;
}
