import type { BossStyle, MobInfo } from '../../types/index.ts';

export const REGISTERED_BOSS_STYLES: readonly BossStyle[] = [
  'dragon',
  'golem',
  'ghost',
  'slime',
];

export const REGISTERED_MOBS: readonly MobInfo[] = [
  {
    id: 'mob-dragon',
    name: '非正規スライム',
    style: 'dragon',
    color: '#ef4444',
    accentColor: '#facc15',
  },
  {
    id: 'mob-golem',
    name: 'O(N²) ミニゴーレム',
    style: 'golem',
    color: '#64748b',
    accentColor: '#22d3ee',
  },
  {
    id: 'mob-ghost',
    name: 'チャタリングおばけ',
    style: 'ghost',
    color: '#8b5cf6',
    accentColor: '#f472b6',
  },
  {
    id: 'mob-slime',
    name: 'ページフォールトスライム',
    style: 'slime',
    color: '#38bdf8',
    accentColor: '#fde047',
  },
];

export function createSeededRng(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickRaidRoster(options?: {
  seed?: string;
  mobCount?: number;
  overrideBossStyle?: BossStyle;
}): { bossStyle: BossStyle; mobs: MobInfo[] } {
  const rng =
    options?.seed && options.seed.length > 0
      ? createSeededRng(options.seed)
      : Math.random;

  const bossStyle =
    options?.overrideBossStyle ??
    REGISTERED_BOSS_STYLES[Math.floor(rng() * REGISTERED_BOSS_STYLES.length)];

  const targetCount = Math.max(0, options?.mobCount ?? 2);
  const shuffled = [...REGISTERED_MOBS];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const mobs: MobInfo[] = [];
  if (shuffled.length > 0) {
    for (let i = 0; i < targetCount; i++) {
      mobs.push(shuffled[i % shuffled.length]);
    }
  }

  return { bossStyle, mobs };
}

export function resolveMobForFloor(
  mobs: readonly MobInfo[] | undefined,
  floor: number,
  fallback: { name: string; style: BossStyle; color: string; accentColor: string },
): MobInfo {
  if (mobs && mobs.length > 0) {
    const idx = (Math.max(1, floor) - 1) % mobs.length;
    return mobs[idx];
  }
  return {
    id: 'mob-fallback',
    ...fallback,
  };
}

export function deriveLectureTitleFromFileNames(
  fileNames: readonly string[],
  fallback = '講義レイド',
): string {
  for (const raw of fileNames) {
    const cleaned = raw
      .trim()
      .replace(/\.(pdf|pptx|png)$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60)
      .trim();
    if (cleaned) return cleaned;
  }
  return fallback;
}
