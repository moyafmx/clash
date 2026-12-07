import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRandom } from '../src/random.ts';

const draws = (seed: number, count = 1000) => {
  const random = createRandom(seed);
  return Array.from({ length: count }, () => random.next());
};

test('one seed gives one sequence and another seed a different one', () => {
  assert.deepEqual(draws(42), draws(42));
  assert.notDeepEqual(draws(42), draws(43));
  assert.ok(draws(7).every(value => value >= 0 && value < 1));
});

test('a seed wider than 32 bits is rejected rather than repeating a narrower seed', () => {
  assert.throws(() => createRandom(2 ** 32 + 1), RangeError);
  assert.throws(() => createRandom(1.5), RangeError);
  assert.deepEqual(draws(-(2 ** 31)), draws(-(2 ** 31)));
});

test('integers cover both bounds and nothing outside them', () => {
  const random = createRandom(1);
  const seen = new Set(Array.from({ length: 2000 }, () => random.int(-2, 3)));
  assert.deepEqual(
    [...seen].sort((a, b) => a - b),
    [-2, -1, 0, 1, 2, 3],
  );
  assert.throws(() => random.int(3, 2), RangeError);
});

test('a truncated Gaussian stays in bounds and centers on its mean', () => {
  const random = createRandom(2);
  const values = Array.from({ length: 20_000 }, () => random.truncGauss(4, 6, -5, 15));
  assert.ok(values.every(value => value >= -5 && value <= 15));
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(Math.abs(mean - 4) < 0.5, `mean ${mean}`);
  assert.throws(() => random.truncGauss(0, 1, 2, 1), RangeError);
});

test('weighted choice follows its weights and never picks a zero weight', () => {
  const random = createRandom(3);
  const counts = { a: 0, b: 0, c: 0 };
  const weights = { a: 1, b: 3, c: 0 };
  for (let draw = 0; draw < 40_000; draw++) counts[random.choice(['a', 'b', 'c'] as const, item => weights[item])]++;
  assert.equal(counts.c, 0);
  assert.ok(Math.abs(counts.b / counts.a - 3) < 0.15, `ratio ${counts.b / counts.a}`);
  assert.throws(() => random.choice([]), RangeError);
  assert.throws(() => random.choice(['a'], () => -1), RangeError);
  assert.throws(() => random.choice(['a'], () => 0), RangeError);
});

test('chance matches its probability', () => {
  const random = createRandom(4);
  const hits = Array.from({ length: 50_000 }, () => random.chance(0.25)).filter(Boolean).length;
  assert.ok(Math.abs(hits / 50_000 - 0.25) < 0.01);
});
