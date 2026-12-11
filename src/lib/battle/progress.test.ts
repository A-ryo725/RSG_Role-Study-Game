import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTLE_PLANS,
  createInitialEnemy,
  applyHitToEnemy,
  minimumHitsToClear,
  planGenerationBatches,
  buildBattlePlan,
  mobHpForFloor,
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
  assert.equal(minimumHitsToClear(BATTLE_PLANS.hard), 30);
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

test('mob count is derived from main question count', () => {
  assert.equal(BATTLE_PLANS.easy.mobCount, 7);
  assert.equal(BATTLE_PLANS.normal.mobCount, 8);
  assert.equal(BATTLE_PLANS.hard.mobCount, 9);
  assert.equal(BATTLE_PLANS.hard.lastMobHp, 1);
  assert.equal(mobHpForFloor(BATTLE_PLANS.hard, 8), 3);
  assert.equal(mobHpForFloor(BATTLE_PLANS.hard, 9), 1);
});

test('all-hit run ends exactly at main question count', () => {
  for (const plan of Object.values(BATTLE_PLANS)) {
    let enemy = createInitialEnemy(plan);
    let hits = 0;
    for (;;) {
      hits++;
      const r = applyHitToEnemy(enemy, plan);
      enemy = r.enemy;
      if (r.bossDefeated) break;
    }
    assert.equal(hits, plan.mobStageQuestions);
  }
});

test('buildBattlePlan reduces last mob hp for remainder', () => {
  const p = buildBattlePlan({ mobHp: 3, bossHp: 4, mobStageQuestions: 15, bossStageQuestions: 5 });
  assert.equal(p.mobCount, 4);
  assert.equal(p.lastMobHp, 2);
  assert.equal(minimumHitsToClear(p), 15);
});
