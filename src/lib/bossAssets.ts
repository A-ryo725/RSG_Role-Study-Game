import { BossStyle } from '@/types';

// 将来 Google Cloud Storage へ移行した際は環境変数 NEXT_PUBLIC_ASSET_BASE_URL のみ設定すれば一括切替可能
const ASSET_BASE = (
  process.env.NEXT_PUBLIC_ASSET_BASE_URL || '/bosses'
).replace(/\/$/, '');

export interface BossTheme {
  id: BossStyle;
  subjectLabel: string;
  attributeLabel: string;
  bossName: string;
  bossTitle: string;
  chibiName: string;
  primaryColor: string;
  accentColor: string;
  frameBorder: string;
  badgeBgClass: string;
  hpGradient: string;
  glowShadow: string;
}

export const BOSS_THEMES: Record<BossStyle, BossTheme> = {
  dragon: {
    id: 'dragon',
    subjectLabel: 'データベース',
    attributeLabel: '炎属性',
    bossName: '第三正規化ドラゴン',
    bossTitle: '落単の魔神',
    chibiName: 'せいきたん',
    primaryColor: '#dc2626',
    accentColor: '#facc15',
    frameBorder: '#facc15',
    badgeBgClass: 'bg-rose-600 text-white',
    hpGradient: 'from-rose-600 to-orange-400',
    glowShadow: 'drop-shadow-[0_12px_16px_rgba(220,38,38,0.45)]',
  },
  golem: {
    id: 'golem',
    subjectLabel: 'アルゴリズム',
    attributeLabel: '岩・結晶属性',
    bossName: '暴走計算量・鉄壁ゴーレム',
    bossTitle: 'O(N²) の守護者',
    chibiName: 'あるごくん',
    primaryColor: '#475569',
    accentColor: '#22d3ee',
    frameBorder: '#22d3ee',
    badgeBgClass: 'bg-slate-700 text-cyan-200',
    hpGradient: 'from-sky-600 to-cyan-300',
    glowShadow: 'drop-shadow-[0_12px_16px_rgba(34,211,238,0.45)]',
  },
  ghost: {
    id: 'ghost',
    subjectLabel: '組込みシステム',
    attributeLabel: '闇・幻影属性',
    bossName: '虚無割り込み・ファントム',
    bossTitle: 'タイマ暴走の亡霊',
    chibiName: 'わりこみん',
    primaryColor: '#7c3aed',
    accentColor: '#f472b6',
    frameBorder: '#f472b6',
    badgeBgClass: 'bg-violet-700 text-pink-200',
    hpGradient: 'from-violet-600 to-pink-400',
    glowShadow: 'drop-shadow-[0_12px_16px_rgba(244,114,182,0.45)]',
  },
  slime: {
    id: 'slime',
    subjectLabel: 'オペレーティングシステム',
    attributeLabel: '水・魔導属性',
    bossName: '仮想記憶・大魔導スライム',
    bossTitle: 'スラッシングの魔物',
    chibiName: 'かそうちゃん',
    primaryColor: '#0ea5e9',
    accentColor: '#fde047',
    frameBorder: '#38bdf8',
    badgeBgClass: 'bg-sky-600 text-amber-200',
    hpGradient: 'from-sky-500 to-cyan-300',
    glowShadow: 'drop-shadow-[0_12px_16px_rgba(56,189,248,0.45)]',
  },
};

export function getBossAssetUrls(style: BossStyle) {
  return {
    boss: `${ASSET_BASE}/${style}/boss.png`,
    chibi: `${ASSET_BASE}/${style}/chibi.png`,
    bgDungeon: `${ASSET_BASE}/${style}/bg-dungeon.jpg`,
    // 2D表示の背景：3D表示と同じ床と壁だけを静止画にしたもの（柱・小物なし。雑魚戦／ボス戦でカメラが違う）
    bg2dMob: `${ASSET_BASE}/${style}/bg-2d-mob.jpg`,
    bg2dBoss: `${ASSET_BASE}/${style}/bg-2d-boss.jpg`,
    // 2D表示のボス・ゆるキャラ：3Dモデルと同じ見た目の透過PNG
    sprite2dBoss: `/sprites/boss_${style}.png`,
    sprite2dChibi: `/sprites/chibi_${style}.png`,
  };
}
