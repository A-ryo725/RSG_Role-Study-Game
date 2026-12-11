import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAccuracy, computeRank, computeEarnedPoints } from './result.ts';

test('computeAccuracy', () => {
  assert.equal(computeAccuracy(7, 9), 78);
  assert.equal(computeAccuracy(0, 0), 0);
});

test('computeRank', () => {
  assert.equal(computeRank(false, 100), '落単');
  assert.equal(computeRank(true, 90), 'S');
  assert.equal(computeRank(true, 75), 'A');
  assert.equal(computeRank(true, 55), 'B');
  assert.equal(computeRank(true, 54), 'C');
});

test('computeEarnedPoints', () => {
  assert.equal(computeEarnedPoints(true, 10, 4), 540);
  assert.equal(computeEarnedPoints(false, 3, 2), 40);
});
