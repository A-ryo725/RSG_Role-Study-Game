// リザルト画面：獲得単位Ptの2段階カウントアップ演出の計算（純粋関数）

/** 0 → ステージクリア基本ポイントまでのカウントアップ時間（ms） */
export const BASE_COUNT_MS = 850;
/** 基本ポイント到達後、追加ボーナス行を表示するまでの間（ms） */
export const BONUS_SHOW_DELAY_MS = 800;
/** 追加ボーナス行の表示後、上の数字へ加算を始めるまでの間（ms） */
export const BONUS_ADD_DELAY_MS = 800;
/** 追加ボーナスを上の数字へ加算するアニメーション時間（ms） */
export const BONUS_COUNT_MS = 600;

export const BONUS_SHOW_AT_MS = BASE_COUNT_MS + BONUS_SHOW_DELAY_MS;
export const BONUS_ADD_START_MS = BONUS_SHOW_AT_MS + BONUS_ADD_DELAY_MS;
export const BONUS_ADD_END_MS = BONUS_ADD_START_MS + BONUS_COUNT_MS;

export interface PointsAnimationState {
  displayedPt: number;
  showBonus: boolean;
  addingBonus: boolean;
  done: boolean;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * 経過時間（ms）に応じた獲得ポイント表示の状態を返す。
 * 1. 0 → basePt へカウントアップ
 * 2. 少し待って追加ボーナス行を表示
 * 3. basePt → basePt + bonusPt へカウントアップ
 */
export function samplePointsAnimation(
  elapsedMs: number,
  basePt: number,
  bonusPt: number
): PointsAnimationState {
  const safeBase = Math.max(0, Math.round(basePt));
  const safeBonus = Math.max(0, Math.round(bonusPt));
  const total = safeBase + safeBonus;

  if (elapsedMs <= 0) {
    return { displayedPt: 0, showBonus: false, addingBonus: false, done: false };
  }

  if (elapsedMs < BASE_COUNT_MS) {
    const progress = easeOutCubic(elapsedMs / BASE_COUNT_MS);
    return {
      displayedPt: Math.round(safeBase * progress),
      showBonus: false,
      addingBonus: false,
      done: false,
    };
  }

  if (elapsedMs < BONUS_SHOW_AT_MS) {
    return {
      displayedPt: safeBase,
      showBonus: false,
      addingBonus: false,
      done: false,
    };
  }

  if (safeBonus <= 0) {
    return {
      displayedPt: safeBase,
      showBonus: true,
      addingBonus: false,
      done: true,
    };
  }

  if (elapsedMs < BONUS_ADD_START_MS) {
    return {
      displayedPt: safeBase,
      showBonus: true,
      addingBonus: false,
      done: false,
    };
  }

  if (elapsedMs < BONUS_ADD_END_MS) {
    const progress = easeOutCubic((elapsedMs - BONUS_ADD_START_MS) / BONUS_COUNT_MS);
    return {
      displayedPt: Math.round(safeBase + safeBonus * progress),
      showBonus: true,
      addingBonus: true,
      done: false,
    };
  }

  return {
    displayedPt: total,
    showBonus: true,
    addingBonus: false,
    done: true,
  };
}
