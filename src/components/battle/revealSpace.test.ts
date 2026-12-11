import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeRevealSpace } from './revealSpace.ts';

// 回答中 = 共通部分 + 回答中だけの行 + 余白、解説中 = 共通部分 + 解説の枠 + 余白
const heights = (slot: number, rows: number) => {
  const s = computeRevealSpace({ revealSlotHeight: slot, answeringOnlyHeight: rows });
  return { answering: rows + s.answering, reveal: slot + s.reveal, s };
};

test('回答中と解説中の高さが同じになる（PC：回答中だけの行なし）', () => {
  for (const slot of [0, 26.5, 120, 180]) {
    const h = heights(slot, 0);
    assert.equal(h.answering, h.reveal);
    assert.equal(h.s.reveal, 0);
  }
});

test('解説の枠が高いとき（長い解説）は回答中に余白を足し、解説中は足さない', () => {
  const h = heights(162, 46);
  assert.equal(h.answering, h.reveal);
  assert.equal(h.answering, 162);
  assert.equal(h.s.reveal, 0);
});

test('解説が短く回答中の行のほうが高いときは解説中に余白を足す', () => {
  const h = heights(30, 46);
  assert.equal(h.answering, h.reveal);
  assert.equal(h.reveal, 46);
  assert.equal(h.s.answering, 0);
});

test('負の値は 0 として扱う', () => {
  assert.deepEqual(computeRevealSpace({ revealSlotHeight: -5, answeringOnlyHeight: -1 }), {
    answering: 0,
    reveal: 0,
  });
});
