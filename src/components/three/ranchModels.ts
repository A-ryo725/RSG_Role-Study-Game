import type { GlbModelSpec } from './bossModels.ts';

// ==========================================
// 牧場の島の小物の 3D モデル（public/models/ranch の .glb。TRELLIS.2 で作成）
// どれも Y が上。正面が +Z を向いていないものは modelRotationY で回す。
// 読み込めないときは RanchDioramaScene.tsx / RanchPondWaterfall.tsx の図形の簡易モデルを出す。
// ==========================================

const dir = '/models/ranch';

export const RANCH_MODELS = {
  barn: { url: `${dir}/prop_barn_web.glb`, height: 3.0, lift: 0 },
  silo: { url: `${dir}/prop_silo_web.glb`, height: 3.2, lift: 0 },
  windmillTower: { url: `${dir}/prop_windmill_tower_web.glb`, height: 2.7, lift: 0 },
  /** 寝かせた羽根（XZ 平面）。横幅で大きさを決め、使う側で立てて回す */
  windmillBlades: { url: `${dir}/prop_windmill_blades_web.glb`, height: 2.5, lift: 0, fitBy: 'width' },
  /** 丸い面が ±X を向いているので、カメラ側へ回す */
  hayBales: { url: `${dir}/prop_hay_bales_web.glb`, height: 1.1, lift: 0, modelRotationY: Math.PI / 2 - 0.5 },
  feedTrough: { url: `${dir}/prop_feed_trough_web.glb`, height: 0.62, lift: 0 },
  waterTroughMilkCan: { url: `${dir}/prop_water_trough_milk_can_web.glb`, height: 0.85, lift: 0 },
  /** 板が +X を向いているので、正面（+Z）へ回す */
  signboard: {
    url: `${dir}/prop_signboard_web.glb`,
    height: 1.05,
    lift: 0,
    modelRotationY: -Math.PI / 2,
  },
  /** 木（島に6本。置く側で本ごとに拡大・回転する） */
  tree: { url: `${dir}/prop_tree_web.glb`, height: 2.0, lift: 0 },
  treeStump: { url: `${dir}/prop_tree_stump_web.glb`, height: 0.5, lift: 0 },
  entranceArch: { url: `${dir}/prop_sign_arch_web.glb`, height: 1.45, lift: 0 },
  /** 島のまわりに浮かぶ小島（位置は岩の中心なので、lift で下げて底をそろえる） */
  floatingIslandLarge: { url: `${dir}/prop_floating_island_web.glb`, height: 1.25, lift: -0.75 },
  /**
   * 大きな島の下の岩盤（同じ浮島のモデルを島の横幅まで広げ、高さを半分にする）。
   * 上面の芝生・小道・丘・池はコードの地面のまま。モデルの縦横比は 0.804 : 0.992
   */
  islandBase: {
    url: `${dir}/prop_floating_island_web.glb`,
    height: 14.4,
    lift: 0,
    fitBy: 'width',
    scaleY: 0.5,
  },
  /**
   * 滝が流れる段々の崖。水路が +Z を向いているので、島の外（池の小川の向き）へ回す。
   * 水の通り道（RanchPondWaterfall.tsx の FALL_PATH）はこの大きさ・位置の段に合わせてある
   */
  waterfallCliff: {
    url: `${dir}/prop_waterfall_cliff_web.glb`,
    height: 3.29,
    lift: 0,
    modelRotationY: Math.PI / 2,
  },
  /** 滝つぼを囲む岩の輪（真ん中が空いている）。中の水面はコードで描く */
  plungeRocks: {
    url: `${dir}/prop_rock_circle_web.glb`,
    height: 4.2,
    lift: 0,
    fitBy: 'width',
    scaleY: 0.6,
  },
  /** 滝の崖と滝つぼを乗せる下の島（浮島のモデルを流用）。横幅 6.4 で崖の底と岩の輪がまるごと乗る */
  plungeBase: {
    url: `${dir}/prop_floating_island_web.glb`,
    height: 6.4,
    lift: 0,
    fitBy: 'width',
    scaleY: 0.6,
  },
  floatingIslandSmall: { url: `${dir}/prop_floating_island_web.glb`, height: 1.0, lift: -0.6 },
  /** 水の入っていない池の器。小川の出口が -Z なので +X（島の縁）へ回す。水はコードで描く */
  pondBasin: {
    url: `${dir}/prop_stone_pond_empty_web.glb`,
    height: 3.6,
    lift: 0,
    fitBy: 'width',
    modelRotationY: -Math.PI / 2,
    scaleY: 0.55,
  },
} satisfies Record<string, GlbModelSpec>;

/** 風車の羽根の軸の位置（塔のモデルの高さ 1 あたり）。塔の .glb から測った値 */
export const WINDMILL_HUB = { y: 0.737, z: 0.443 };
