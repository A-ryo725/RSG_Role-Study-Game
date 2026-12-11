// リザルト計算(純粋関数)
export const COMBO_BONUS_PER = 10;
const VICTORY_BASE_POINTS = 150;
const POINTS_PER_CORRECT = 35;
const DEFEAT_POINTS = 40;
const RANK_S_MIN = 90;
const RANK_A_MIN = 75;
const RANK_B_MIN = 55;

export type BattleRank = '落単' | 'S' | 'A' | 'B' | 'C';

export function computeAccuracy(correctCount: number, askedCount: number): number {
  if (askedCount <= 0) return 0;
  return Math.round((correctCount / askedCount) * 100);
}

export function computeRank(victory: boolean, accuracyPct: number): BattleRank {
  if (!victory) return '落単';
  if (accuracyPct >= RANK_S_MIN) return 'S';
  if (accuracyPct >= RANK_A_MIN) return 'A';
  if (accuracyPct >= RANK_B_MIN) return 'B';
  return 'C';
}

export function computeEarnedPoints(victory: boolean, correctCount: number, maxCombo: number): number {
  const base = victory ? VICTORY_BASE_POINTS + correctCount * POINTS_PER_CORRECT : DEFEAT_POINTS;
  return base + (victory ? maxCombo * COMBO_BONUS_PER : 0);
}
