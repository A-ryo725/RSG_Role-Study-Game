import type { BossStyle } from '../../types/index.ts';

// ==========================================
// バトル3Dのカメラと、敵が画面のどこに映るかの計算
// three を読み込まない小さなファイル（ページからも読む）
// ==========================================

export type Vec3 = [number, number, number];

export interface BattleCameraPose {
  position: Vec3;
  /** カメラが見る点（敵の中心の高さ） */
  target: Vec3;
}

/** 縦の画角（度）。three の PerspectiveCamera は縦方向の画角なので、映る高さの割合はステージの横幅によらない */
export const BATTLE_CAMERA_FOV = 42;

/**
 * 雑魚・ボスそれぞれのカメラ。敵の中心の高さを見て、敵がステージの縦の中央に映るようにする。
 * 雑魚↔ボスの切り替えはシーン側でなめらかに動かす。
 */
export const BATTLE_CAMERA: Record<'mob' | 'boss', BattleCameraPose> = {
  mob: { position: [0, 2.25, 5.9], target: [0, 1.02, 0] },
  boss: { position: [0, 3.0, 7.65], target: [0, 1.55, 0] },
};

/** 横から見た点（x は縦位置に影響しない） */
export interface YZ {
  y: number;
  z: number;
}

/** 敵の見た目の上端・下端（ゆれ・ジャンプの一番上／下を含む）と、左右にいちばん張り出す点（x は中心からの距離） */
export interface EnemyExtent {
  top: YZ;
  bottom: YZ;
  side: YZ & { x: number };
}

/**
 * 敵モデル（GlbOrFallback.tsx）の上端・下端。モデルを変えたらここも合わせる。
 * 上端はカメラから遠い側（奥）、下端は手前側の角を使う（カメラが上から見下ろすため、そちらが画面の外側に来る）。
 */
export const ENEMY_EXTENTS_3D: {
  mob: EnemyExtent;
  boss: Record<BossStyle, EnemyExtent>;
  chibi: EnemyExtent;
} = {
  // 雑魚は .glb（bossModels.ts の MOB_MODELS）6体の頂点から測り、いちばん外側を取った値。
  // 上端はガイコツ、下端・横は紫スライム。跳ね 0〜0.32・首振り ±0.25rad を含む
  mob: {
    top: { y: 1.92, z: -0.53 },
    bottom: { y: 0.1, z: 0.7 },
    side: { x: 0.77, y: 0.12, z: 0.21 },
  },
  // ボスは .glb（bossModels.ts の高さ・位置で置いたもの）の頂点から測った値。
  // ゆれ ±0.14・首振り ±0.16rad を含む。モデルや bossModels.ts の値を変えたら測り直す
  boss: {
    dragon: {
      top: { y: 3.14, z: 0.16 },
      bottom: { y: -0.14, z: 0.75 },
      side: { x: 2.03, y: 1.12, z: 0.57 },
    },
    golem: {
      top: { y: 2.84, z: -0.1 },
      bottom: { y: -0.14, z: 0.57 },
      side: { x: 1.33, y: 0.85, z: 0.31 },
    },
    slime: {
      top: { y: 2.64, z: -0.92 },
      bottom: { y: -0.14, z: 0.79 },
      side: { x: 1.33, y: 0.85, z: 0.21 },
    },
    ghost: {
      top: { y: 2.64, z: 0.07 },
      bottom: { y: 0.16, z: -0.2 },
      side: { x: 1.09, y: 1.2, z: 0.25 },
    },
  },
  // ゆるキャラ（×1.35、ジャンプ 0.72）。.glb のゆるキャラ（高さ 1.5、横幅の半分 0.6 以下）もこの中に収まる。頭の上端 ≒ 0.1 + 1.35 × (1.55 + 0.72)。横は胴 ≒0.67 × 1.35
  chibi: {
    top: { y: 3.2, z: 0 },
    bottom: { y: 0.05, z: 0.6 },
    side: { x: 1.0, y: 1.2, z: 0.4 },
  },
};

/**
 * 横から見た点 (y, z) がステージのどの高さに映るか（0 = 上端、1 = 下端）。
 * カメラは x=0 にあり、左右には回さない前提。
 */
export function projectToStageY(
  point: YZ,
  pose: BattleCameraPose,
  fovDeg: number = BATTLE_CAMERA_FOV
): number {
  const [, cy, cz] = pose.position;
  const [, ty, tz] = pose.target;
  // 視線方向（yz 平面）
  let fy = ty - cy;
  let fz = tz - cz;
  const fl = Math.hypot(fy, fz);
  fy /= fl;
  fz /= fl;
  // 画面の上方向（視線に直交し、y が正）
  const uy = -fz;
  const uz = fy;
  const vy = point.y - cy;
  const vz = point.z - cz;
  const depth = vy * fy + vz * fz;
  const up = vy * uy + vz * uz;
  const ndc = up / (depth * Math.tan((fovDeg * Math.PI) / 360));
  return 0.5 - ndc / 2;
}

/** 敵の上端・下端・中心がステージのどの高さに映るか（0 = 上端、1 = 下端） */
export function enemyStageFrame3D(
  extent: EnemyExtent,
  pose: BattleCameraPose,
  fovDeg: number = BATTLE_CAMERA_FOV
): { top: number; bottom: number; center: number } {
  const top = projectToStageY(extent.top, pose, fovDeg);
  const bottom = projectToStageY(extent.bottom, pose, fovDeg);
  return { top, bottom, center: (top + bottom) / 2 };
}

/**
 * 敵が中心から左右にどこまで映るか（ステージの高さに対する割合）。
 * 縦の画角が決まっているので、横の px も「ステージの高さ × この値」になり、ステージの横幅によらない。
 */
export function enemyHalfWidthRatio3D(
  extent: EnemyExtent,
  pose: BattleCameraPose,
  fovDeg: number = BATTLE_CAMERA_FOV
): number {
  const [, cy, cz] = pose.position;
  const [, ty, tz] = pose.target;
  let fy = ty - cy;
  let fz = tz - cz;
  const fl = Math.hypot(fy, fz);
  fy /= fl;
  fz /= fl;
  const depth = (extent.side.y - cy) * fy + (extent.side.z - cz) * fz;
  // NDC の 1 は画面の高さの半分（縦横の px の比は同じ）
  return extent.side.x / (depth * Math.tan((fovDeg * Math.PI) / 360)) / 2;
}
