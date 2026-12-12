import type { BossStyle } from '../../types/index.ts';

// ==========================================
// ボス・ゆるキャラの 3D モデル（public/models の .glb）
// three を読み込まない小さなファイル（カメラ計算やテストからも読む）
// ==========================================

export interface GlbModelSpec {
  url: string;
  /** 表示するときの高さ（この高さに合わせて拡大する） */
  height: number;
  /** 足元を床からどれだけ浮かせるか */
  lift: number;
  /** 前後の位置ずらし（奥行きのあるモデルを奥へ下げて、画面の縦の中央に寄せる） */
  offsetZ?: number;
}

/**
 * バトルのボス。どれも Y が上、顔が +Z（カメラ側）を向いている。
 * 高さ・位置を変えたら battleCamera.ts の ENEMY_EXTENTS_3D.boss も測り直す。
 */
export const BOSS_MODELS: Record<BossStyle, GlbModelSpec> = {
  dragon: { url: '/models/boss_dragon.glb', height: 3.0, lift: 0, offsetZ: -0.5 },
  golem: { url: '/models/boss_golem.glb', height: 2.7, lift: 0 },
  slime: { url: '/models/boss_slime.glb', height: 2.5, lift: 0, offsetZ: -0.5 },
  ghost: { url: '/models/boss_ghost.glb', height: 2.2, lift: 0.3 },
};

/** ボス撃破後に出てくるゆるキャラ。読み込めないときは簡易モデルを使う */
// スライムは横に広いので、画面からはみ出さないよう少し低めにする
export const CHIBI_MODELS: Partial<Record<BossStyle, GlbModelSpec>> = {
  dragon: { url: '/models/chibi_dragon.glb', height: 1.55, lift: 0 },
  slime: { url: '/models/chibi_slime.glb', height: 1.3, lift: 0 },
  ghost: { url: '/models/chibi_ghost.glb', height: 1.5, lift: 0 },
  golem: { url: '/models/chibi_golem.glb', height: 1.5, lift: 0 },
};
