import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ReviewItem } from '../types/index.ts';
import {
  createSeededShuffleRng,
  shuffleReviewItem,
  shuffleReviewItems,
} from './reviewShuffle.ts';

function makeItem(id = 'q1', correctIndex = 0): ReviewItem {
  return {
    questionId: id,
    monsterId: 'mon-1',
    prompt: 'テスト問題',
    choices: ['選択肢A', '選択肢B', '選択肢C', '選択肢D'],
    correctIndex,
    evidence: '根拠テキスト',
    pageNumber: 3,
    leitnerBox: 1,
  };
}

test('shuffleReviewItem preserves all choices and keeps correct answer aligned', () => {
  const original = makeItem('q1', 0);
  const expectedCorrectText = original.choices[original.correctIndex];
  const shuffled = shuffleReviewItem(original, createSeededShuffleRng('seed-a'));

  assert.equal(shuffled.choices.length, original.choices.length);
  assert.deepEqual([...shuffled.choices].sort(), [...original.choices].sort());
  assert.equal(shuffled.choices[shuffled.correctIndex], expectedCorrectText);
  // 元の配列を変更していないこと
  assert.equal(original.correctIndex, 0);
});

test('shuffleReviewItems distributes correctIndex across positions with different seeds', () => {
  const base = [makeItem('q1', 0), makeItem('q2', 0), makeItem('q3', 0)];
  const seenPositions = new Set<number>();

  for (let i = 0; i < 30; i++) {
    const result = shuffleReviewItems(base, `monster-${i}`);
    for (let idx = 0; idx < result.length; idx++) {
      assert.equal(
        result[idx].choices[result[idx].correctIndex],
        base[idx].choices[base[idx].correctIndex],
      );
      seenPositions.add(result[idx].correctIndex);
    }
  }

  assert.equal(seenPositions.size >= 3, true);
  assert.equal([...seenPositions].some((pos) => pos !== 0), true);
});

test('shuffleReviewItems is deterministic for the same seed', () => {
  const items = [makeItem('q1', 0), makeItem('q2', 2)];
  const first = shuffleReviewItems(items, 'same-seed');
  const second = shuffleReviewItems(items, 'same-seed');
  assert.deepEqual(first, second);
});

test('shuffleReviewItem handles single-choice and out-of-range correctIndex safely', () => {
  const single: ReviewItem = { ...makeItem('single', 0), choices: ['のみ'] };
  assert.deepEqual(shuffleReviewItem(single), single);

  const outOfRange = makeItem('oob', 99);
  const res = shuffleReviewItem(outOfRange, createSeededShuffleRng('oob'));
  assert.equal(res.correctIndex, 99);
});
