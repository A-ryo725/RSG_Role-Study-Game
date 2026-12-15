// 難易度ごとの階層設定と敵の進行(純粋関数)
import type { Difficulty } from '../../types/index.ts';

export interface BattlePlan {
  mobCount: number; // 雑魚の数(本体問題数から自動計算)
  mobHp: number;
  lastMobHp: number; // 最後の雑魚の体力(割り切れない分を減らす)
  bossHp: number;
  mobStageQuestions: number; // 本体問題数
  bossStageQuestions: number; // 予備問題数
}

type PlanBase = Pick<BattlePlan, 'mobHp' | 'bossHp' | 'mobStageQuestions' | 'bossStageQuestions'>;

// 全問攻撃成功でちょうど本体問題数で終わるように雑魚の数を決める
export function buildBattlePlan(base: PlanBase): BattlePlan {
  const mobTotalHp = Math.max(1, base.mobStageQuestions - base.bossHp);
  const mobCount = Math.ceil(mobTotalHp / base.mobHp);
  const lastMobHp = mobTotalHp - (mobCount - 1) * base.mobHp;
  return { ...base, mobCount, lastMobHp };
}

export const BATTLE_PLANS: Record<Difficulty, BattlePlan> = {
  easy: buildBattlePlan({ mobHp: 1, bossHp: 3, mobStageQuestions: 5, bossStageQuestions: 3 }),
  // 雑魚：やさしい 体力1×2体／ふつう 体力2×3体／鬼 体力3×4体（最後の1体は体力1）
  normal: buildBattlePlan({ mobHp: 2, bossHp: 4, mobStageQuestions: 10, bossStageQuestions: 4 }),
  hard: buildBattlePlan({ mobHp: 3, bossHp: 5, mobStageQuestions: 15, bossStageQuestions: 5 }),
};

export function mobHpForFloor(plan: BattlePlan, floor: number): number {
  return floor >= plan.mobCount ? plan.lastMobHp : plan.mobHp;
}

export const GENERATION_BATCH_SIZE = 10; // 問題生成の1回あたりの問題数

export interface EnemyState {
  kind: 'mob' | 'boss';
  floor: number;
  hp: number;
  maxHp: number;
}

export function createInitialEnemy(plan: BattlePlan): EnemyState {
  const hp = mobHpForFloor(plan, 1);
  return { kind: 'mob', floor: 1, hp, maxHp: hp };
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
      : {
          kind: 'mob',
          floor: enemy.floor + 1,
          hp: mobHpForFloor(plan, enemy.floor + 1),
          maxHp: mobHpForFloor(plan, enemy.floor + 1),
        };
  return { enemy: next, mobDefeated: true, bossDefeated: false };
}

export function minimumHitsToClear(plan: BattlePlan): number {
  return (plan.mobCount - 1) * plan.mobHp + plan.lastMobHp + plan.bossHp;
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
