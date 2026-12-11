import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTLE_PLANS,
  createInitialEnemy,
  applyHitToEnemy,
  minimumHitsToClear,
  planGenerationBatches,
} from './progress.ts';

const normal = BATTLE_PLANS.normal;

test('createInitialEnemy', () => {
  assert.deepEqual(createInitialEnemy(normal), { kind: 'mob', floor: 1, hp: 2, maxHp: 2 });
});

test('mob with hp 2 loses 1 hp', () => {
  const r = applyHitToEnemy(createInitialEnemy(normal), normal);
  assert.deepEqual(r.enemy, { kind: 'mob', floor: 1, hp: 1, maxHp: 2 });
  assert.equal(r.mobDefeated, false);
  assert.equal(r.bossDefeated, false);
});

test('defeating floor 1 mob moves to floor 2', () => {
  const r = applyHitToEnemy({ kind: 'mob', floor: 1, hp: 1, maxHp: 2 }, normal);
  assert.deepEqual(r.enemy, { kind: 'mob', floor: 2, hp: 2, maxHp: 2 });
  assert.equal(r.mobDefeated, true);
  assert.equal(r.bossDefeated, false);
});

test('defeating last mob spawns boss', () => {
  const r = applyHitToEnemy({ kind: 'mob', floor: 8, hp: 1, maxHp: 2 }, normal);
  assert.deepEqual(r.enemy, { kind: 'boss', floor: 9, hp: 4, maxHp: 4 });
  assert.equal(r.mobDefeated, true);
});

test('defeating boss', () => {
  const r = applyHitToEnemy({ kind: 'boss', floor: 9, hp: 1, maxHp: 4 }, normal);
  assert.equal(r.bossDefeated, true);
  assert.equal(r.mobDefeated, false);
  assert.equal(r.enemy.hp, 0);
  assert.equal(r.enemy.kind, 'boss');
});

test('minimumHitsToClear', () => {
  assert.equal(minimumHitsToClear(BATTLE_PLANS.easy), 10);
  assert.equal(minimumHitsToClear(BATTLE_PLANS.normal), 20);
  assert.equal(minimumHitsToClear(BATTLE_PLANS.hard), 29);
});

test('planGenerationBatches', () => {
  const m = { stage: 'mob', count: 10 };
  assert.deepEqual(planGenerationBatches(BATTLE_PLANS.easy), [m, { stage: 'boss', count: 5 }]);
  assert.deepEqual(planGenerationBatches(BATTLE_PLANS.normal), [m, m, { stage: 'boss', count: 7 }]);
  assert.deepEqual(planGenerationBatches(BATTLE_PLANS.hard), [m, m, m, { stage: 'boss', count: 10 }]);
});

test('first 10 questions can always be mob questions', () => {
  for (const p of Object.values(BATTLE_PLANS)) assert.ok(p.mobStageQuestions >= 10);
});
