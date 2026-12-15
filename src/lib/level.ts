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

/** 今のレベルの中で貯まっている割合（0〜100、切り捨て）。最大レベルは100。 */
export function levelProgressPct(info: LevelInfo): number {
  if (info.nextExp <= 0) return 100;
  return Math.min(100, Math.floor((info.currentExp / info.nextExp) * 100));
}

/** 経験値バーの1区間（あるレベルで fromPct → toPct まで伸びる） */
export interface LevelBarSegment { level: number; fromPct: number; toPct: number }

/**
 * 獲得前→獲得後の経験値バーの動きを区間に分ける。
 * レベルが上がるたびに 100% で区切り、次のレベルは 0% から余りの分だけ伸ばす（繰り上がり）。
 */
export function levelBarSegments(expBefore: number, expGained: number): LevelBarSegment[] {
  const before = levelFromExp(expBefore);
  const after = levelFromExp(Math.max(0, expBefore) + Math.max(0, expGained));
  if (after.level === before.level) {
    return [{ level: before.level, fromPct: levelProgressPct(before), toPct: levelProgressPct(after) }];
  }
  const segments: LevelBarSegment[] = [{ level: before.level, fromPct: levelProgressPct(before), toPct: 100 }];
  for (let level = before.level + 1; level < after.level; level++) segments.push({ level, fromPct: 0, toPct: 100 });
  segments.push({ level: after.level, fromPct: 0, toPct: levelProgressPct(after) });
  return segments;
}
