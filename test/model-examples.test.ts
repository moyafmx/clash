import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkLogicalModelExamples } from '../scripts/model-examples.ts';

const markdown = readFileSync('docs/design/LOGICAL-DATA-MODEL.md', 'utf8');

test('all documented JSON rows parse and the kickoff example matches its tested fixture', () => {
  assert.equal(checkLogicalModelExamples(markdown), 17);
});

test('documentation checks reject invalid JSON, invalid rows, and valid records that drift from the fixture', () => {
  assert.throws(
    () => checkLogicalModelExamples(markdown.replace('"team_id": "CLE"', '"team_id": "cle"')),
    /Model example at line .*Invalid Team/,
  );
  assert.throws(
    () => checkLogicalModelExamples(markdown.replace('"team_id": "CLE"', '"team_id":')),
    /Model example at line/,
  );
  for (const replacement of ['"kickoff2"', '"touchback"'])
    assert.throws(
      () => checkLogicalModelExamples(markdown.replace('"event_name": "kickoff"', `"event_name": ${replacement}`)),
      /Documented Event differs from the kickoff-touchback fixture/,
    );
  assert.throws(
    () => checkLogicalModelExamples(markdown.replace('"play_duration_seconds": 0', '"play_duration_seconds": 1')),
    /Documented Play differs from the kickoff-touchback fixture/,
  );
});

test('documentation checks require usable markers and both kickoff fixture bindings', () => {
  for (const [before, after, message] of [
    ['model-example: Team', 'model-example: Unknown', /Unknown model-example marker/],
    ['model-example: Team', 'model-example: Team unexpected', /Unknown model-example marker/],
    ['model-example: Team', 'model-example: Team fixture=kickoff-touchback extra', /Unknown model-example marker/],
    ['model-example: Team', 'model-example: Team fixture=kickoff-touchback', /Unexpected or duplicate/],
    ['```json', '```text', /must be followed by a JSON code block/],
    ['Play fixture=kickoff-touchback', 'Play', /Missing kickoff-touchback fixture examples: Play/],
    ['<!-- model-example: Team -->', '', /Every logical-model JSON code block needs/],
  ] as const)
    assert.throws(() => checkLogicalModelExamples(markdown.replace(before, after)), message);
  assert.throws(
    () => checkLogicalModelExamples(markdown.replace(/```json\n[\s\S]*?\n```/, '```json\n[]\n```')),
    /must contain at least one row/,
  );
});
