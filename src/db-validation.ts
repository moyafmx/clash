import { readFileSync } from 'node:fs';
import type { DuckDBConnection } from '@duckdb/node-api';
import { checkEvents, checkPlays } from './model.ts';
import { parseEventRow, parseGameRow, parseGameStateRow, parsePlayerRow, parsePlayRow } from './rows.ts';

async function checkRelationship(connection: DuckDBConnection, query: string, description: string): Promise<void> {
  const sql = readFileSync(new URL(`../database/${query}`, import.meta.url), 'utf8');
  const violations = (await connection.runAndReadAll(sql)).getRows();
  if (violations.length)
    throw new RangeError(`${description} relationship violations: ${violations.map(row => row.join(':')).join(', ')}`);
}
/** Checks completed batches; SQL primary keys already enforce uniqueness on both sides. */
export async function checkStoredPlayStates(connection: DuckDBConnection): Promise<void> {
  await checkRelationship(connection, 'validate-play-states.sql', 'Play/Game State');
}
export async function checkStoredEvents(connection: DuckDBConnection): Promise<void> {
  await checkRelationship(connection, 'validate-events.sql', 'Play/Event');
  await checkRelationship(connection, 'validate-action-teams.sql', 'Action/Game Teams');
}
export async function checkStoredDatabase(connection: DuckDBConnection): Promise<void> {
  await checkStoredPlayStates(connection);
  await checkStoredEvents(connection);
  async function rows<T>(table: string, parse: (value: unknown) => T): Promise<T[]> {
    return (await connection.runAndReadAll(`SELECT * FROM ${table}`)).getRowObjectsJson().map(parse);
  }
  const games = await rows('dim_games', parseGameRow);
  const players = await rows('dim_players', parsePlayerRow);
  const plays = await rows('fact_plays', parsePlayRow);
  const events = await rows('fact_events', parseEventRow);
  const states = await rows('fact_game_states', parseGameStateRow);
  const situations = plays.map(play => {
    const initial = states.find(s => s.gameId === play.gameId && s.playId === play.playId);
    if (!initial) throw new RangeError('Missing Initial Game State');
    if (['kickoff', 'onsideKick', 'extraPoint', 'twoPointConversion'].includes(play.playType) && initial.down !== null)
      throw new RangeError('Kick and conversion states require null down and distance');
    const next = states
      .filter(s => s.gameId === play.gameId && s.playId > play.playId)
      .sort((a, b) => a.playId - b.playId)[0];
    return {
      gameId: play.gameId,
      playId: play.playId,
      initialYardsToGoal: initial.yardsToGoal,
      endingYardsToGoal: next?.yardsToGoal,
    };
  });
  const outcomes = checkEvents({ games, players, plays, events, situations });
  const contexts = outcomes.map(outcome => {
    const initialState = states.find(s => s.gameId === outcome.gameId && s.playId === outcome.playId);
    const play = plays.find(p => p.gameId === outcome.gameId && p.playId === outcome.playId);
    if (!initialState || !play) throw new RangeError('Missing Initial Game State or Play');
    const actions = events.filter(e => e.gameId === play.gameId && e.playId === play.playId);
    const next = states
      .filter(s => s.gameId === play.gameId && s.playId > play.playId)
      .sort((a, b) => a.playId - b.playId)[0];
    const nextPlay = plays.find(p => p.gameId === play.gameId && p.playId === next?.playId);
    const implicitOutcome =
      outcome.touchdownTeamId === null &&
      ((play.playType === 'fieldGoal' && actions.some(e => e.eventName === 'fieldGoalMissed')) ||
        ((play.playType === 'rush' || play.playType === 'pass') &&
          initialState.down === 4 &&
          play.yardGain !== null &&
          initialState.yardsToDown !== null &&
          play.yardGain < initialState.yardsToDown &&
          !actions.some(e => e.eventName === 'possessionChange')));
    // Next-state possession supplies the Rulebook's implicit award, not an invented Event.
    const adjudicated = implicitOutcome && next && !['kickoff', 'onsideKick'].includes(nextPlay?.playType ?? '');
    return {
      initialState,
      possessionTeamIdAfterPlay: adjudicated ? next.possessionTeamId : outcome.possessionTeamIdAfterEvents,
      touchdownTeamId: outcome.touchdownTeamId,
    };
  });
  checkPlays({ plays, contexts });
  for (const game of games) {
    const ordered = states.filter(s => s.gameId === game.gameId).sort((a, b) => a.playId - b.playId);
    for (const [i, initial] of ordered.entries()) {
      if (initial.playId === 999) continue;
      const play = plays.find(p => p.gameId === game.gameId && p.playId === initial.playId);
      const next = ordered[i + 1];
      if (!play || !next) continue;
      const endClock = initial.clockSecondsRemaining - play.playDurationSeconds;
      if (next.playId === 999) {
        const context = contexts.find(
          c => c.initialState.gameId === game.gameId && c.initialState.playId === play.playId,
        );
        if (next.possessionTeamId !== context?.possessionTeamIdAfterPlay)
          throw new RangeError('Final possession disagrees with last Play outcome');
        if (next.period !== initial.period || next.clockSecondsRemaining !== endClock)
          throw new RangeError('Final Clock disagrees with last Play outcome');
      } else if (next.period === initial.period) {
        if (
          play.clockRunStopAfterPlay === 'running'
            ? next.clockSecondsRemaining > endClock
            : next.clockSecondsRemaining !== endClock
        )
          throw new RangeError('Clock continuity disagrees with prior Play');
      }
    }
  }
}
