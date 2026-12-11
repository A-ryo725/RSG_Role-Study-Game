import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAdvanceDeadlineMs, shouldAdvance, secondsUntilAdvance } from './advance.ts';

const base = { playerCount: 4, revealAtMs: 0 };

test('nobody ready: false at 29.9s', () => {
  assert.equal(shouldAdvance({ ...base, readyCount: 0, nowMs: 29_900, firstReadyAtMs: null }), false);
});

test('forces advance at 30s with nobody ready', () => {
  assert.equal(shouldAdvance({ ...base, readyCount: 0, nowMs: 30_000, firstReadyAtMs: null }), true);
});

test('first ready at 5s: 14.9s false, 15.0s true', () => {
  assert.equal(shouldAdvance({ ...base, readyCount: 1, nowMs: 14_900, firstReadyAtMs: 5_000 }), false);
  assert.equal(shouldAdvance({ ...base, readyCount: 1, nowMs: 15_000, firstReadyAtMs: 5_000 }), true);
});

test('first ready at 25s: deadline is 30s', () => {
  assert.equal(getAdvanceDeadlineMs(0, 25_000), 30_000);
  assert.equal(getAdvanceDeadlineMs(0, null), 30_000);
  assert.equal(getAdvanceDeadlineMs(0, 5_000), 15_000);
});

test('all ready advances immediately', () => {
  assert.equal(shouldAdvance({ ...base, readyCount: 4, nowMs: 2_000, firstReadyAtMs: 2_000 }), true);
});

test('secondsUntilAdvance', () => {
  assert.equal(secondsUntilAdvance(15_000, 5_200), 10);
  assert.equal(secondsUntilAdvance(15_000, 20_000), 0);
});
