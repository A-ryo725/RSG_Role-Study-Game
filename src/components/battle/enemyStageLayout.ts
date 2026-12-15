import type { BossStyle } from '../../types/index.ts';
import {
  BATTLE_CAMERA,
  ENEMY_EXTENTS_3D,
  enemyHalfWidthRatio3D,
  enemyStageFrame3D,
} from '../three/battleCamera.ts';

// ==========================================
// バトルステージ上の「敵の名前（敵のすぐ上）・体力バー（すぐ下）・斬撃（敵の中心）」と
// 「左右のプレイヤー表示（左に2人・右に2人）」の位置をステージの大きさから決める（純粋関数）。
// 3D はカメラの映り方、2D は画像の置き方から求める。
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

/**
 * 左右のプレイヤー表示（片側に上下2枚）。base はスマホ、sm は sm（640px）以上。
 * inset はステージの左右の端から（上部HUDのタグと同じ inset-x-2 / sm:inset-x-3）。
 */
const CARD = {
  inset: { base: 8, sm: 12 },
  /** ステージ下端とのすきま */
  bottomInset: { base: 6, sm: 10 },
  /** 上部HUDのタグとのすきま */
  topGap: { base: 4, sm: 8 },
  /** 上下のカードのすきま */
  gap: { base: 4, sm: 8 },
  /** 幅 = ステージ幅 × ratio を [min, max] に収める */
  widthRatio: { base: 0.27, sm: 0.2 },
  width: { base: { min: 40, max: 96 }, sm: { min: 150, max: 240 } },
  height: { base: { min: 24, max: 40 }, sm: { min: 40, max: 72 } },
  /** カードと敵のすきま（3D で敵が広いときはカードを細くしてあける） */
  enemyMargin: { base: 8, sm: 12 },
};
/** プレイヤー表示をステージの外に置くとき、タグの下に敵用に残す高さ */
const NO_CARDS_MIN_ENEMY_PX = 64;
/** カードの幅がこれより狭いときは名前を出さずアバターだけにする */
const CARD_NAME_MIN_WIDTH = 60;

/** 斬撃の大きさ（敵の高さ × 倍率、上下限あり） */
const SLASH_SCALE = 1.15;
const SLASH_MIN_PX = 72;
const SLASH_MAX_PX = 200;

/** 2D の画像の最大の高さ（雑魚は画像の周りの透明な余白が大きいので、ボスに近い大きさにする） */
const IMAGE_MAX_PX = {
  mob: { base: 176, sm: 200 },
  boss: { base: 224, sm: 256 },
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
  // public/sprites の boss_*.png・chibi_*.png を測った値
  dragon: { boss: [0.188, 0.109, 0.951], chibi: [0.097, 0.099, 0.549] },
  golem: { boss: [0.08, 0.057, 0.789], chibi: [0.104, 0.1, 0.591] },
  slime: { boss: [0.066, 0.062, 0.823], chibi: [0.182, 0.185, 0.629] },
  ghost: { boss: [0.075, 0.051, 0.83], chibi: [0.151, 0.143, 0.588] },
};
/** 2D の雑魚（public/sprites/mob_*.png）の余白。6体のうち、上下の余白がいちばん小さい値・横幅がいちばん広い値 */
const MOB_IMAGE_PADDING: ImageBox = [0.158, 0.111, 0.668];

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
  /**
   * プレイヤー表示をステージの左右に置くか（省略時 true）。
   * false はステージの外（下の帯）に並べるので、名前・バー・2D の絵をカードに合わせて細くしない
   */
  sideCards?: boolean;
}

/** 左右のプレイヤー表示の置き場所（左右対称。片側に上下2枚） */
export interface SideCardsLayout {
  /** ステージの左右の端からカードの外側の端まで */
  inset: number;
  width: number;
  /** 1枚の高さ */
  height: number;
  /** 上のカードの上端（ステージ上端から） */
  top: number;
  /** 上下のカードのすきま */
  gap: number;
  /** 名前を出す幅があるか（狭いときはアバターと〇✕だけ） */
  showName: boolean;
}

export interface EnemyStageLayout {
  /** ステージが低く、文字とバーを小さくしているか */
  compact: boolean;
  cards: SideCardsLayout;
  /** カードがタグの下に収まるのに要るステージの高さ（ステージの min-height に使う） */
  minStageHeight: number;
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
  const sideCards = input.sideCards ?? true;
  const nameBase = isSm ? NAME_SIZE.sm : NAME_SIZE.base;
  const barBase = isSm ? BAR_SIZE.sm : BAR_SIZE.base;
  // 敵の上下に名前・バーを置くのに要る高さ
  const needTop = EDGE_PX + nameBase.height + LABEL_GAP_PX;
  const needBottom = EDGE_PX + barBase.height + LABEL_GAP_PX;

  // 3D の敵モデルの上下・左右の端
  const extent3d = showChibi
    ? ENEMY_EXTENTS_3D.chibi
    : kind === 'mob'
    ? ENEMY_EXTENTS_3D.mob
    : ENEMY_EXTENTS_3D.boss[bossStyle];

  // 左右のタグの間の幅
  const tagGap = Math.max(0, W - 2 * (hud.sideWidth + NAME_TAG_MARGIN_PX));

  // 左右のプレイヤー表示：タグの下からステージ下端までの帯に、上下2枚を縦の中央ぞろえで置く
  const bp = isSm ? 'sm' : 'base';
  const cardInset = CARD.inset[bp];
  const cardGapY = CARD.gap[bp];
  const cardMinH = CARD.height[bp].min;
  const cardBandTop = hud.bottom + CARD.topGap[bp];
  const cardBandBottom = H - CARD.bottomInset[bp];
  const cardH = Math.floor(
    clamp((cardBandBottom - cardBandTop - cardGapY) / 2, cardMinH, CARD.height[bp].max)
  );
  const stackH = cardH * 2 + cardGapY;
  const cardTop = Math.round(
    Math.max(cardBandTop, (cardBandTop + cardBandBottom - stackH) / 2)
  );
  const minStageHeight = sideCards
    ? Math.ceil(cardBandTop + cardMinH * 2 + cardGapY + CARD.bottomInset[bp])
    : Math.ceil(hud.bottom + NO_CARDS_MIN_ENEMY_PX);
  let cardW = clamp(W * CARD.widthRatio[bp], CARD.width[bp].min, CARD.width[bp].max);
  if (mode === '3d' && sideCards) {
    // 3D は敵の横幅がステージの高さで決まるので、敵にかからない幅までカードを細くする
    const enemyHalf = enemyHalfWidthRatio3D(extent3d, BATTLE_CAMERA[kind]) * H;
    const room = W / 2 - enemyHalf - cardInset - CARD.enemyMargin[bp];
    cardW = Math.max(CARD.width[bp].min, Math.min(cardW, room));
  }
  cardW = Math.floor(cardW);
  const cards: SideCardsLayout = {
    inset: cardInset,
    width: cardW,
    height: cardH,
    top: cardTop,
    gap: cardGapY,
    showName: cardW >= CARD_NAME_MIN_WIDTH,
  };
  // 左右のカードの間の幅（名前・バー用と、2D の絵用）
  const cardSide = sideCards ? cardInset + cardW : 0;
  const cardsGap = Math.max(0, W - 2 * (cardSide + NAME_TAG_MARGIN_PX));
  const cardsEnemyGap = Math.max(0, W - 2 * (cardSide + CARD.enemyMargin[bp]));
  const stackTop = cardTop;

  let enemyTop: number;
  let enemyBottom: number;
  let image: EnemyStageLayout['image'] = null;
  let compact: boolean;

  if (mode === '3d') {
    const frame = enemyStageFrame3D(extent3d, BATTLE_CAMERA[kind]);
    enemyTop = frame.top * H;
    enemyBottom = frame.bottom * H;
    compact = enemyTop < needTop || H - enemyBottom < needBottom;
  } else {
    const [padTop, padBottom, widthRatio] =
      kind === 'mob' && !showChibi ? MOB_IMAGE_PADDING : IMAGE_PADDING[bossStyle][showChibi ? 'chibi' : 'boss'];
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
    // 絵の横幅は左右のカードの間に収める
    const maxImgPx = Math.min(maxPx, cardsEnemyGap / (widthRatio * scale));
    const fitBand = (top: number) =>
      Math.max(0, Math.min(maxImgPx, (bandBottom - top) / visibleRatio));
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
  // 名前・バーがカードと同じ高さに来るときは、左右のカードの間に収まる幅にする
  const besideTags = nameTop < hud.bottom;
  const besideCards = (top: number, h: number) =>
    sideCards && top < stackTop + stackH && top + h > stackTop;
  let widthCap = W * NAME_MAX_WIDTH_RATIO[isSm ? 'sm' : 'base'];
  if (besideCards(nameTop, nameSize.height)) widthCap = Math.min(widthCap, cardsGap);
  const nameMaxWidth = Math.max(
    0,
    besideTags ? Math.min(widthCap, tagGap) : widthCap
  );
  // 入りきらないときは文字を小さくする（下限より小さくはしない）
  const fitFont = nameEm > 0 ? Math.floor(nameMaxWidth / nameEm) : nameSize.font;
  const nameFont = Math.max(NAME_MIN_FONT_PX, Math.min(nameSize.font, fitFont));
  const barTop = Math.min(H - EDGE_PX - barSize.height, enemyBottom + gap);
  // ステージが低くバーがタグの高さまで上がるときは、タグの間に収まる幅にする
  let barWidth = barTop < hud.bottom ? Math.min(barSize.width, tagGap) : barSize.width;
  if (besideCards(barTop, barSize.height)) barWidth = Math.min(barWidth, cardsGap);
  const enemyHeight = Math.max(0, enemyBottom - enemyTop);

  return {
    compact,
    cards,
    minStageHeight,
    name: { top: nameTop, height: nameSize.height, fontSize: nameFont, maxWidth: nameMaxWidth },
    bar: { top: barTop, height: barSize.height, width: barWidth },
    enemyTop,
    enemyBottom,
    slash: {
      centerY: (enemyTop + enemyBottom) / 2,
      // 左右のカードにかからない大きさまで
      size: clamp(
        enemyHeight * SLASH_SCALE,
        SLASH_MIN_PX,
        Math.max(SLASH_MIN_PX, Math.min(SLASH_MAX_PX, cardsEnemyGap))
      ),
    },
    image,
  };
}
