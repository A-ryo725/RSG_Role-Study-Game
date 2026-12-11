// ==========================================
// 回答中と解説表示中で、問題パネル（＝その上のステージ）の高さを同じにするための余白（純粋関数）。
//
// 解説表示中だけ出るもの：解説の枠（正解・解説・PCの「次へ」）
// 回答中だけ出るもの：スマホのタイマーバーとアイテム行（解説中は隠す）
// どちらか低いほうに余白を足して、両方を「高いほう」にそろえる。
// ==========================================

export interface RevealSpaceInput {
  /** 解説の枠の高さ（上のすきまを含む） */
  revealSlotHeight: number;
  /** 解説中に隠れる、回答中だけの行の高さ（PC は 0） */
  answeringOnlyHeight: number;
}

export interface RevealSpace {
  /** 回答中に解説の枠の位置へ足す余白 */
  answering: number;
  /** 解説中に解説の枠の下へ足す余白 */
  reveal: number;
}

export function computeRevealSpace({
  revealSlotHeight,
  answeringOnlyHeight,
}: RevealSpaceInput): RevealSpace {
  const slot = Math.max(0, revealSlotHeight);
  const rows = Math.max(0, answeringOnlyHeight);
  return {
    answering: Math.max(0, slot - rows),
    reveal: Math.max(0, rows - slot),
  };
}
