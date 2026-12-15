// プレイヤーレベル計算(純粋関数)
// 経験値(EXP)はオンライン対戦のステージクリア時だけ、獲得した単位Ptと同じ量が入る。
// レベルは保存せず、累計EXPから毎回計算する(上がり方を後で調整しても保存データと食い違わない)。

/** Lv1 → Lv2 に必要なEXP */
export const LEVEL_BASE_EXP = 300;
/** レベルが1上がるごとに、次のレベルまでの必要EXPが増える量 */
export const LEVEL_STEP_EXP = 150;
export const MAX_LEVEL = 99;

/** level から level+1 に上がるのに必要なEXP */
export function expToNextLevel(level: number): number {
  return LEVEL_BASE_EXP + (Math.max(1, level) - 1) * LEVEL_STEP_EXP;
}

export interface LevelInfo {
  level: number;
  /** 今のレベルに入ってから貯めたEXP */
  currentExp: number;
  /** 次のレベルまでに必要なEXP(最大レベルでは0) */
  nextExp: number;
}

export function levelFromExp(totalExp: number): LevelInfo {
  let rest = Number.isFinite(totalExp) ? Math.max(0, Math.floor(totalExp)) : 0;
  let level = 1;
  while (level < MAX_LEVEL && rest >= expToNextLevel(level)) {
    rest -= expToNextLevel(level);
    level++;
  }
  return { level, currentExp: level >= MAX_LEVEL ? 0 : rest, nextExp: level >= MAX_LEVEL ? 0 : expToNextLevel(level) };
}

/** ステージで得たEXP。クリア(勝利)したときだけ、獲得単位Ptと同じ量。 */
export function computeEarnedExp(victory: boolean, earnedPoints: number): number {
  return victory ? Math.max(0, Math.floor(earnedPoints)) : 0;
}
