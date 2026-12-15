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
  /** 左右の位置ずらし */
  offsetX?: number;
  /** height を何に合わせるか。'width' は横幅・奥行きの大きいほう（平たいモデル用）。既定は 'height' */
  fitBy?: 'height' | 'width';
  /** モデルだけを Y 軸まわりに回す（ラジアン。正面が +Z を向いていないモデル用） */
  modelRotationY?: number;
  /** 高さだけを縮める・伸ばす倍率 */
  scaleY?: number;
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

/**
 * クイズ中の雑魚モンスター。階ごとにこの中から選ぶ（pickMobModel）。
 * 足元を床から 0.1 浮かせた位置に置き、待機中は 0〜0.32 跳ねる。
 * 高さを変えたら battleCamera.ts の ENEMY_EXTENTS_3D.mob も測り直す。
 */
export interface MobModelSpec extends GlbModelSpec {
  /** バトル中に敵の上へ出す名前 */
  name: string;
  /** 2D表示で出す画像（3Dモデルと同じ見た目の透過PNG。public/sprites） */
  image2d: string;
}

export const MOB_MODELS: MobModelSpec[] = [
  { url: '/models/mob_goblin.glb', height: 1.45, lift: 0, name: 'ゴブリン', image2d: '/sprites/mob_goblin.png' },
  { url: '/models/mob_skeleton.glb', height: 1.5, lift: 0, name: 'スケルトン', image2d: '/sprites/mob_skeleton.png' },
  { url: '/models/mob_mushroom.glb', height: 1.4, lift: 0, name: 'マッシュルーム', image2d: '/sprites/mob_mushroom.png' },
  { url: '/models/mob_slime_green.glb', height: 1.3, lift: 0, name: 'グリーンスライム', image2d: '/sprites/mob_slime_green.png' },
  { url: '/models/mob_slime_purple.glb', height: 1.25, lift: 0, name: 'パープルスライム', image2d: '/sprites/mob_slime_purple.png' },
  { url: '/models/mob_slime_red.glb', height: 1.15, lift: 0, name: 'レッドスライム', image2d: '/sprites/mob_slime_red.png' },
];

/** 文字列から 32bit の整数を作る（FNV-1a） */
function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * 何階目にどの雑魚が出るかを決める。
 * ルームごとに出る順番をシャッフルし（同じルームなら全員同じ敵が見える）、
 * 階が進むたびに順に出すので、モデルの数までは同じ敵が続けて出ない。
 */
export function pickMobModel(roomSeed: string, floor: number): MobModelSpec {
  const order = MOB_MODELS.map((_, i) => i);
  let h = hashString(roomSeed);
  for (let i = order.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const index = (((floor - 1) % order.length) + order.length) % order.length;
  return MOB_MODELS[order[index]];
}
