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
    attributeLabel: '🔥 炎属性',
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
    attributeLabel: '💎 岩・結晶属性',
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
    attributeLabel: '👻 闇・幻影属性',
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
    attributeLabel: '💧 水・魔導属性',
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
  };
}

// 雑魚敵の名前から種族を推定し、名前と見た目が一致する画像を返す。
// ボスと同じ種族のときは色相をずらして別個体に見せる。
const MOB_SPECIES: { pattern: RegExp; style: BossStyle }[] = [
  { pattern: /スライム/, style: 'slime' },
  { pattern: /おばけ|ゴースト|ファントム|亡霊/, style: 'ghost' },
  { pattern: /ゴーレム/, style: 'golem' },
  { pattern: /ドラゴン|竜/, style: 'dragon' },
];

export function getMobAsset(mobName: string, bossStyle: BossStyle) {
  const species = MOB_SPECIES.find((m) => m.pattern.test(mobName))?.style ?? bossStyle;
  return {
    src: `${ASSET_BASE}/${species}/boss.png`,
    filter: species === bossStyle ? 'hue-rotate(60deg) saturate(0.8)' : undefined,
  };
}
