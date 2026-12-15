import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeEarnedExp, expToNextLevel, levelBarSegments, levelFromExp, levelProgressPct, MAX_LEVEL } from './level.ts';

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

test('levelProgressPct は今のレベル内の割合（切り捨て）', () => {
  assert.equal(levelProgressPct(levelFromExp(0)), 0);
  assert.equal(levelProgressPct(levelFromExp(150)), 50);
  assert.equal(levelProgressPct(levelFromExp(299)), 99);
  assert.equal(levelProgressPct(levelFromExp(10_000_000)), 100);
});

test('levelBarSegments：レベルが上がらないときは1区間', () => {
  assert.deepEqual(levelBarSegments(60, 90), [{ level: 1, fromPct: 20, toPct: 50 }]);
});

test('levelBarSegments：満了→レベルアップ→余りを次のバーへ持ち越す', () => {
  // Lv1 で 240/300（80%）から +300 → Lv2 で 240/450（53%）
  assert.deepEqual(levelBarSegments(240, 300), [
    { level: 1, fromPct: 80, toPct: 100 },
    { level: 2, fromPct: 0, toPct: 53 },
  ]);
});

test('levelBarSegments：一度に2つ以上上がるときは途中のレベルを0→100で挟む', () => {
  // 0 → 800：Lv1(300) Lv2(450) を越えて Lv3 の 50/600
  assert.deepEqual(levelBarSegments(0, 800), [
    { level: 1, fromPct: 0, toPct: 100 },
    { level: 2, fromPct: 0, toPct: 100 },
    { level: 3, fromPct: 0, toPct: 8 },
  ]);
});
