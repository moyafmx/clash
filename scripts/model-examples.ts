import assert from 'node:assert/strict';
import {
  eventToRow,
  parseEventRow,
  parseGameRow,
  parseGameStateRow,
  parsePlayerGameStatsRow,
  parsePlayerRow,
  parsePlayRow,
  parseTeamGameStatsRow,
  parseTeamRow,
  playToRow,
} from '../src/rows.ts';
import { buildKickoffTouchbackFixture } from '../test/support/game-fixtures.ts';

const parsers = {
  Team: parseTeamRow,
  Player: parsePlayerRow,
  Game: parseGameRow,
  GameState: parseGameStateRow,
  Play: parsePlayRow,
  Event: parseEventRow,
  PlayerGameStats: parsePlayerGameStatsRow,
  TeamGameStats: parseTeamGameStatsRow,
};

function isExampleType(value: string): value is keyof typeof parsers {
  return Object.hasOwn(parsers, value);
}

/** Validates marked JSON rows and keeps the documented kickoff records equal to their tested fixture. */
export function checkLogicalModelExamples(markdown: string): number {
  const fixture = buildKickoffTouchbackFixture();
  const expected = new Map<string, unknown>([
    ['Play', playToRow(fixture.plays[0])],
    ['Event', fixture.events.map(eventToRow)],
  ]);
  let count = 0;
  for (const marker of markdown.matchAll(/<!-- model-example: (.*?) -->/g)) {
    const line = markdown.slice(0, marker.index).split('\n').length;
    try {
      const [type, binding, ...extra] = marker[1].split(' ');
      if (!isExampleType(type) || extra.length || (binding && binding !== 'fixture=kickoff-touchback'))
        throw new TypeError(`Unknown model-example marker: ${marker[1]}`);
      const block = /^\s*```json\n([\s\S]*?)\n```/.exec(markdown.slice(marker.index + marker[0].length));
      if (!block) throw new TypeError('Model example must be followed by a JSON code block');
      const value: unknown = JSON.parse(block[1]);
      const rows: unknown[] = Array.isArray(value) ? value : [value];
      if (!rows.length) throw new TypeError('Model example must contain at least one row');
      for (const row of rows) parsers[type](row);
      if (binding) {
        if (!expected.has(type)) throw new TypeError(`Unexpected or duplicate kickoff fixture binding: ${type}`);
        assert.deepEqual(value, expected.get(type), `Documented ${type} differs from the kickoff-touchback fixture`);
        expected.delete(type);
      }
      count++;
    } catch (error) {
      throw new Error(`Model example at line ${line}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (expected.size) throw new Error(`Missing kickoff-touchback fixture examples: ${[...expected.keys()].join(', ')}`);
  if ([...markdown.matchAll(/^```json$/gm)].length !== count)
    throw new Error('Every logical-model JSON code block needs a model-example marker');
  return count;
}
