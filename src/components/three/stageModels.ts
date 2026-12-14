import type { BossStyle } from '../../types/index.ts';
import type { GlbModelSpec } from './bossModels.ts';

// ==========================================
// バトルのステージ（柱・足元の飾り・奥の背景物）の 3D モデル（public/models/stage の .glb）
// ステージはそのルームのボスのテーマで、雑魚戦から同じものを出す。
// three を読み込まない小さなファイル（テストからも読む）
// ==========================================

export interface StageModelSpec extends GlbModelSpec {
  /** Y 軸まわりの向き（ラジアン）。正面が +Z を向いていないモデルを回す */
  rotationY?: number;
}

export interface StageTheme {
  /** 左右に並べる柱 */
  pillar: StageModelSpec;
  /** 床に置く飾り */
  prop: StageModelSpec;
  /** 敵の後ろに置く背景物 */
  back: StageModelSpec;
  /** 床のチェック柄の2色 */
  floorColors: [string, string];
  /** 背景とフォグの色 */
  fogColor: string;
  /** 柱の近くに置く点光源の色 */
  lightColor: string;
  /** 奥の壁のレンガの色 [目地, レンガ] */
  wallColors: [string, string];
}

const dir = '/models/stage';

/**
 * ボスごとのステージ。どのモデルも Y が上。
 * スライムの石碑（stage_slime_back_web）は横（+X）を向いているので回して正面に向ける。
 */
export const STAGE_THEMES: Record<BossStyle, StageTheme> = {
  dragon: {
    pillar: { url: `${dir}/stage_dragon_pillar_web.glb`, height: 3.6, lift: 0 },
    prop: { url: `${dir}/stage_dragon_prop_web.glb`, height: 0.75, lift: 0 },
    back: { url: `${dir}/stage_dragon_back_web.glb`, height: 3.6, lift: 0 },
    floorColors: ['#2a1814', '#36201a'],
    fogColor: '#170d0b',
    lightColor: '#fb923c',
    wallColors: ['#120a08', '#3a211b'],
  },
  ghost: {
    pillar: { url: `${dir}/stage_ghost_pillar_web.glb`, height: 3.6, lift: 0 },
    prop: { url: `${dir}/stage_ghost_prop_web.glb`, height: 1.1, lift: 0 },
    back: { url: `${dir}/stage_ghost_back_web.glb`, height: 3.8, lift: 0 },
    floorColors: ['#1c1730', '#261f3f'],
    fogColor: '#110e1d',
    lightColor: '#c084fc',
    wallColors: ['#0d0a17', '#2a2244'],
  },
  golem: {
    pillar: { url: `${dir}/stage_golem_pillar_web.glb`, height: 3.6, lift: 0 },
    prop: { url: `${dir}/stage_golem_prop_web.glb`, height: 1.0, lift: 0 },
    back: { url: `${dir}/stage_golem_back_web.glb`, height: 3.8, lift: 0 },
    floorColors: ['#1c2230', '#262e40'],
    fogColor: '#0f131c',
    lightColor: '#22d3ee',
    wallColors: ['#0a0d14', '#283144'],
  },
  slime: {
    pillar: { url: `${dir}/stage_slime_pillar_web.glb`, height: 3.4, lift: 0 },
    prop: { url: `${dir}/stage_slime_prop_web.glb`, height: 0.6, lift: 0 },
    back: {
      url: `${dir}/stage_slime_back_web.glb`,
      height: 3.6,
      lift: 0,
      rotationY: -Math.PI / 2,
    },
    floorColors: ['#13232b', '#1a3039'],
    fogColor: '#0b161c',
    lightColor: '#38bdf8',
    wallColors: ['#071014', '#1b343d'],
  },
};

export type Placement = { position: [number, number, number]; rotationY: number };

/** 柱の位置（敵は原点。中央を空けて左右に置く） */
export const STAGE_PILLAR_PLACEMENTS: Placement[] = [
  { position: [-3.6, 0, -1.2], rotationY: 0.25 },
  { position: [3.6, 0, -1.2], rotationY: -0.25 },
  { position: [-4.1, 0, 1.6], rotationY: 0.4 },
  { position: [4.1, 0, 1.6], rotationY: -0.4 },
];

/** 床の飾りの位置 */
export const STAGE_PROP_PLACEMENTS: Placement[] = [
  { position: [-2.3, 0, 0.6], rotationY: 0.5 },
  { position: [2.4, 0, -0.2], rotationY: -0.6 },
];

/** 奥の背景物の位置 */
export const STAGE_BACK_PLACEMENT: Placement = { position: [0, 0, -3.6], rotationY: 0 };

/** そのボスのステージで使うモデル（先読み用） */
export function stageModelsOf(style: BossStyle): StageModelSpec[] {
  const t = STAGE_THEMES[style];
  return [t.pillar, t.prop, t.back];
}
