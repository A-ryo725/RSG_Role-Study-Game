import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeEarnedExp, expToNextLevel, levelFromExp, MAX_LEVEL } from './level.ts';

test('expToNextLevel はレベルごとに増える', () => {
  assert.equal(expToNextLevel(1), 300);
  assert.equal(expToNextLevel(2), 450);
  assert.equal(expToNextLevel(3), 600);
});

test('levelFromExp', () => {
  assert.deepEqual(levelFromExp(0), { level: 1, currentExp: 0, nextExp: 300 });
  assert.deepEqual(levelFromExp(299), { level: 1, currentExp: 299, nextExp: 300 });
  assert.deepEqual(levelFromExp(300), { level: 2, currentExp: 0, nextExp: 450 });
  assert.deepEqual(levelFromExp(800), { level: 3, currentExp: 50, nextExp: 600 });
});

test('levelFromExp は不正値をLv1として扱い、最大レベルで止まる', () => {
  assert.equal(levelFromExp(-10).level, 1);
  assert.equal(levelFromExp(Number.NaN).level, 1);
  assert.deepEqual(levelFromExp(10_000_000), { level: MAX_LEVEL, currentExp: 0, nextExp: 0 });
});

test('computeEarnedExp はクリア時だけ獲得Ptと同じ量', () => {
  assert.equal(computeEarnedExp(true, 620), 620);
  assert.equal(computeEarnedExp(false, 40), 0);
});
