import type { BossStyle } from '../../types/index.ts';
import {
  BATTLE_CAMERA,
  ENEMY_EXTENTS_3D,
  enemyStageFrame3D,
} from '../three/battleCamera.ts';

// ==========================================
// バトルステージ上の「敵の名前（敵のすぐ上）・体力バー（すぐ下）・斬撃（敵の中心）」の位置を
// ステージの大きさから決める（純粋関数）。3D はカメラの映り方、2D は画像の置き方から求める。
// ==========================================

/** 敵と名前・バーのすきま */
const LABEL_GAP_PX = 4;
const LABEL_GAP_COMPACT_PX = 2;
/** ステージの上端・下端から最低限あける幅 */
const EDGE_PX = 2;

/** 名前の文字の大きさ・行の高さ（スマホ／sm以上／ステージが低いとき） */
const NAME_SIZE = {
  base: { font: 11, height: 14 },
  sm: { font: 16, height: 20 },
  compact: { font: 10, height: 11 },
};
/** 体力バーの高さ・幅 */
const BAR_SIZE = {
  base: { height: 12, width: 160 },
  sm: { height: 16, width: 288 },
  compact: { height: 8, width: 112 },
  compactSm: { height: 8, width: 160 },
};

/** 名前と左右のタグのすきま */
const NAME_TAG_MARGIN_PX = 6;
/** 名前の最大幅（ステージ幅に対する割合。タグの行にかからないとき） */
const NAME_MAX_WIDTH_RATIO = { base: 0.6, sm: 0.5 };
/** タグの間が狭いときに文字を小さくする下限（これでも入らなければ … で切る） */
const NAME_MIN_FONT_PX = 8;

/** 名前の幅のおおよそ（em）。全角は 1em、半角は 0.6em（太字の目安） */
export function estimateTextEm(text: string): number {
  let em = 0;
  for (const ch of text) em += /[\u0020-\u007e\u00b2\u00b3]/.test(ch) ? 0.6 : 1;
  return em;
}

/** 斬撃の大きさ（敵の高さ × 倍率、上下限あり） */
const SLASH_SCALE = 1.15;
const SLASH_MIN_PX = 72;
const SLASH_MAX_PX = 200;

/** 2D の画像の最大の高さ（以前の max-h-32 / sm:max-h-36、max-h-44 / sm:max-h-52 と同じ） */
const IMAGE_MAX_PX = {
  mob: { base: 128, sm: 144 },
  boss: { base: 176, sm: 208 },
};
/** 2D：ふわふわ浮く動き（animate-float-slow）の上への移動量 */
const IMAGE_FLOAT_PX = 5;
/** 2D：撃破中（ゆるキャラ表示中）の拡大（scale-110） */
const IMAGE_DEFEAT_SCALE = 1.1;

/**
 * 画像（public/bosses/{style}/boss.png・chibi.png、正方形）の透明な余白を除いた絵の範囲。
 * [上の余白, 下の余白, 絵の横幅]（画像の一辺に対する割合）。
 * 名前とバーを絵のすぐ上・すぐ下に置き、絵が左右のタグの下に入らないようにするのに使う。画像を差し替えたら測り直す。
 */
type ImageBox = [padTop: number, padBottom: number, widthRatio: number];
const IMAGE_PADDING: Record<BossStyle, { boss: ImageBox; chibi: ImageBox }> = {
  dragon: { boss: [0.178, 0.096, 0.9], chibi: [0.096, 0.096, 0.55] },
  golem: { boss: [0.074, 0.041, 0.81], chibi: [0.104, 0.099, 0.59] },
  slime: { boss: [0.051, 0.053, 0.875], chibi: [0.182, 0.159, 0.67] },
  ghost: { boss: [0.068, 0.07, 0.79], chibi: [0.151, 0.141, 0.59] },
};

/** 上部HUDの左右のタグ（Q/B○F、3D表示・COMBO）が占める範囲 */
export interface StageHud {
  /** 左右それぞれ、ステージの端からタグの内側の端までの幅の大きいほう */
  sideWidth: number;
  /** ステージ上端からタグの下端まで */
  bottom: number;
}

export interface EnemyStageLayoutInput {
  stageHeight: number;
  stageWidth: number;
  hud: StageHud;
  /** 名前の幅（em）。estimateTextEm で求める */
  nameEm: number;
  /** 画面幅が sm（640px）以上か */
  isSm: boolean;
  mode: '3d' | 'ui';
  kind: 'mob' | 'boss';
  bossStyle: BossStyle;
  /** ボス撃破後のゆるキャラを表示中か */
  showChibi: boolean;
}

export interface EnemyStageLayout {
  /** ステージが低く、文字とバーを小さくしているか */
  compact: boolean;
  name: { top: number; height: number; fontSize: number; maxWidth: number };
  bar: { top: number; height: number; width: number };
  /** 敵の見た目の上端・下端（ステージ上端からの px） */
  enemyTop: number;
  enemyBottom: number;
  slash: { centerY: number; size: number };
  /** 2D のときの画像の置き場所（3D では null） */
  image: { top: number; height: number } | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function computeEnemyStageLayout(input: EnemyStageLayoutInput): EnemyStageLayout {
  const { stageHeight: H, stageWidth: W, hud, nameEm, isSm, mode, kind, bossStyle, showChibi } =
    input;
  const nameBase = isSm ? NAME_SIZE.sm : NAME_SIZE.base;
  const barBase = isSm ? BAR_SIZE.sm : BAR_SIZE.base;
  // 敵の上下に名前・バーを置くのに要る高さ
  const needTop = EDGE_PX + nameBase.height + LABEL_GAP_PX;
  const needBottom = EDGE_PX + barBase.height + LABEL_GAP_PX;

  // 左右のタグの間の幅
  const tagGap = Math.max(0, W - 2 * (hud.sideWidth + NAME_TAG_MARGIN_PX));
  let enemyTop: number;
  let enemyBottom: number;
  let image: EnemyStageLayout['image'] = null;
  let compact: boolean;

  if (mode === '3d') {
    const extent = showChibi
      ? ENEMY_EXTENTS_3D.chibi
      : kind === 'mob'
      ? ENEMY_EXTENTS_3D.mob
      : ENEMY_EXTENTS_3D.boss[bossStyle];
    const frame = enemyStageFrame3D(extent, BATTLE_CAMERA[kind]);
    enemyTop = frame.top * H;
    enemyBottom = frame.bottom * H;
    compact = enemyTop < needTop || H - enemyBottom < needBottom;
  } else {
    const [padTop, padBottom, widthRatio] = IMAGE_PADDING[bossStyle][showChibi ? 'chibi' : 'boss'];
    const scale = showChibi ? IMAGE_DEFEAT_SCALE : 1;
    const maxPx = IMAGE_MAX_PX[kind === 'mob' && !showChibi ? 'mob' : 'boss'][isSm ? 'sm' : 'base'];
    // 絵の見える部分（拡大・浮く動きを含む）が上下の名前・バーの間に入る大きさにする
    const visibleRatio = (1 - padTop - padBottom) * scale;
    compact = H - needTop - needBottom - IMAGE_FLOAT_PX < maxPx * visibleRatio * 0.6;
    const nameH = compact ? NAME_SIZE.compact.height : nameBase.height;
    const barH = compact ? BAR_SIZE.compact.height : barBase.height;
    const gap = compact ? LABEL_GAP_COMPACT_PX : LABEL_GAP_PX;
    // 名前とバーを置いた残りの帯に、絵の見える部分を中央ぞろえで入れる
    let bandTop = EDGE_PX + nameH + gap + IMAGE_FLOAT_PX;
    const bandBottom = H - EDGE_PX - barH - gap;
    const fitBand = (top: number) => Math.max(0, Math.min(maxPx, (bandBottom - top) / visibleRatio));
    let imgH = fitBand(bandTop);
    // 絵がタグの行まで上がり、横幅が左右のタグの間に入らないとき（スマホ）は、
    // 「横幅をタグの間に収める」か「絵をタグより下に置く」のうち、大きく映せるほうにする
    if (bandTop < hud.bottom && imgH * widthRatio * scale > tagGap) {
      const narrowH = Math.max(0, tagGap / (widthRatio * scale));
      const belowTop = hud.bottom + IMAGE_FLOAT_PX;
      const belowH = fitBand(belowTop);
      if (belowH > narrowH) {
        bandTop = belowTop;
        imgH = belowH;
      } else {
        imgH = narrowH;
      }
    }
    const visibleCenterInImage = (padTop + (1 - padBottom)) / 2;
    const imgTop =
      (bandTop + bandBottom) / 2 - imgH * (visibleCenterInImage - 0.5) * scale - imgH / 2;
    image = { top: imgTop, height: imgH };
    const imgCenter = imgTop + imgH / 2;
    enemyTop = imgCenter + (imgTop + imgH * padTop - imgCenter) * scale - IMAGE_FLOAT_PX;
    enemyBottom = imgCenter + (imgTop + imgH * (1 - padBottom) - imgCenter) * scale;
  }

  const nameSize = compact ? NAME_SIZE.compact : nameBase;
  const barSize = compact ? (isSm ? BAR_SIZE.compactSm : BAR_SIZE.compact) : barBase;
  const gap = compact ? LABEL_GAP_COMPACT_PX : LABEL_GAP_PX;

  const nameTop = Math.max(EDGE_PX, enemyTop - gap - nameSize.height);
  // 名前がタグと同じ高さに来るときは、左右のタグの間に収まる幅にし、狭ければ文字を小さくする
  const besideTags = nameTop < hud.bottom;
  const widthCap = W * NAME_MAX_WIDTH_RATIO[isSm ? 'sm' : 'base'];
  const nameMaxWidth = Math.max(
    0,
    besideTags ? Math.min(widthCap, tagGap) : widthCap
  );
  // 入りきらないときは文字を小さくする（下限より小さくはしない）
  const fitFont = nameEm > 0 ? Math.floor(nameMaxWidth / nameEm) : nameSize.font;
  const nameFont = Math.max(NAME_MIN_FONT_PX, Math.min(nameSize.font, fitFont));
  const barTop = Math.min(H - EDGE_PX - barSize.height, enemyBottom + gap);
  // ステージが低くバーがタグの高さまで上がるときは、タグの間に収まる幅にする
  const barWidth = barTop < hud.bottom ? Math.min(barSize.width, tagGap) : barSize.width;
  const enemyHeight = Math.max(0, enemyBottom - enemyTop);

  return {
    compact,
    name: { top: nameTop, height: nameSize.height, fontSize: nameFont, maxWidth: nameMaxWidth },
    bar: { top: barTop, height: barSize.height, width: barWidth },
    enemyTop,
    enemyBottom,
    slash: {
      centerY: (enemyTop + enemyBottom) / 2,
      size: clamp(enemyHeight * SLASH_SCALE, SLASH_MIN_PX, SLASH_MAX_PX),
    },
    image,
  };
}
