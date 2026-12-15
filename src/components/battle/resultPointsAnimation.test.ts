import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_COUNT_MS,
  BONUS_ADD_END_MS,
  BONUS_ADD_START_MS,
  BONUS_SHOW_AT_MS,
  samplePointsAnimation,
} from './resultPointsAnimation.ts';

test('0ms では 0Pt で追加ボーナスはまだ非表示', () => {
  const s = samplePointsAnimation(0, 200, 40);
  assert.deepEqual(s, { displayedPt: 0, showBonus: false, addingBonus: false, done: false });
});

test('基本ポイントのカウントアップ中は 0 と basePt の間を推移しボーナス非表示', () => {
  const s = samplePointsAnimation(BASE_COUNT_MS / 2, 200, 40);
  assert.ok(s.displayedPt > 0 && s.displayedPt < 200);
  assert.equal(s.showBonus, false);
  assert.equal(s.addingBonus, false);
  assert.equal(s.done, false);
});

test('基本ポイント到達後は一度 basePt で止まり、その後追加ボーナス行を表示する', () => {
  const beforeShow = samplePointsAnimation(BASE_COUNT_MS, 200, 40);
  assert.equal(beforeShow.displayedPt, 200);
  assert.equal(beforeShow.showBonus, false);

  const shown = samplePointsAnimation(BONUS_SHOW_AT_MS, 200, 40);
  assert.equal(shown.displayedPt, 200);
  assert.equal(shown.showBonus, true);
  assert.equal(shown.addingBonus, false);
  assert.equal(shown.done, false);
});

test('追加ボーナス加算中は basePt から合計値へ増え、完了後は合計値で終了する', () => {
  const mid = samplePointsAnimation((BONUS_ADD_START_MS + BONUS_ADD_END_MS) / 2, 200, 40);
  assert.ok(mid.displayedPt > 200 && mid.displayedPt < 240);
  assert.equal(mid.showBonus, true);
  assert.equal(mid.addingBonus, true);
  assert.equal(mid.done, false);

  const end = samplePointsAnimation(BONUS_ADD_END_MS, 200, 40);
  assert.deepEqual(end, { displayedPt: 240, showBonus: true, addingBonus: false, done: true });
});

test('追加ボーナスが 0pt のときはボーナス行表示時点で完了する', () => {
  const s = samplePointsAnimation(BONUS_SHOW_AT_MS, 200, 0);
  assert.deepEqual(s, { displayedPt: 200, showBonus: true, addingBonus: false, done: true });
});
