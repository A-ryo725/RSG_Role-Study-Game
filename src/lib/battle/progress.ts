// 難易度ごとの階層設定と敵の進行(純粋関数)
import type { Difficulty } from '../../types/index.ts';

export interface BattlePlan {
  mobCount: number;
  mobHp: number;
  bossHp: number;
  mobStageQuestions: number;
  bossStageQuestions: number;
}

export const BATTLE_PLANS: Record<Difficulty, BattlePlan> = {
  easy: { mobCount: 7, mobHp: 1, bossHp: 3, mobStageQuestions: 10, bossStageQuestions: 5 },
  normal: { mobCount: 8, mobHp: 2, bossHp: 4, mobStageQuestions: 20, bossStageQuestions: 7 },
  hard: { mobCount: 8, mobHp: 3, bossHp: 5, mobStageQuestions: 30, bossStageQuestions: 10 },
};

export const GENERATION_BATCH_SIZE = 10; // 問題生成の1回あたりの問題数

export interface EnemyState {
  kind: 'mob' | 'boss';
  floor: number;
  hp: number;
  maxHp: number;
}

export function createInitialEnemy(plan: BattlePlan): EnemyState {
  return { kind: 'mob', floor: 1, hp: plan.mobHp, maxHp: plan.mobHp };
}

export function applyHitToEnemy(
  enemy: EnemyState,
  plan: BattlePlan,
): { enemy: EnemyState; mobDefeated: boolean; bossDefeated: boolean } {
  const hp = Math.max(0, enemy.hp - 1);
  if (hp > 0) return { enemy: { ...enemy, hp }, mobDefeated: false, bossDefeated: false };
  if (enemy.kind === 'boss') {
    return { enemy: { ...enemy, hp: 0 }, mobDefeated: false, bossDefeated: true };
  }
  const next: EnemyState =
    enemy.floor >= plan.mobCount
      ? { kind: 'boss', floor: plan.mobCount + 1, hp: plan.bossHp, maxHp: plan.bossHp }
      : { kind: 'mob', floor: enemy.floor + 1, hp: plan.mobHp, maxHp: plan.mobHp };
  return { enemy: next, mobDefeated: true, bossDefeated: false };
}

export function minimumHitsToClear(plan: BattlePlan): number {
  return plan.mobCount * plan.mobHp + plan.bossHp;
}

export function planGenerationBatches(
  plan: BattlePlan,
  batchSize = GENERATION_BATCH_SIZE,
): { stage: 'mob' | 'boss'; count: number }[] {
  const batches: { stage: 'mob' | 'boss'; count: number }[] = [];
  for (let left = plan.mobStageQuestions; left > 0; left -= batchSize) {
    batches.push({ stage: 'mob', count: Math.min(batchSize, left) });
  }
  batches.push({ stage: 'boss', count: plan.bossStageQuestions });
  return batches;
}
