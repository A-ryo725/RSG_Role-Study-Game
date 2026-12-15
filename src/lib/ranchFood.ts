export type RanchFoodType = 'apple' | 'honey' | 'pancake';

export type RanchFoodInventory = Record<RanchFoodType, number>;

export const RANCH_FOOD_STORAGE_KEY = 'ranch-food-inventory';
export const RANCH_FOOD_UPDATED_EVENT = 'ranch-food-updated';

export interface RanchFoodDef {
  id: RanchFoodType;
  name: string;
  emoji: string;
  image: string;
  cost: number;
  boostLevel: number;
  description: string;
  shortEffect: string;
}

export const RANCH_FOODS: readonly RanchFoodDef[] = [
  {
    id: 'apple',
    name: '知識のリンゴ',
    emoji: '🍎',
    image: '/images/items/food-apple.png',
    cost: 30,
    boostLevel: 1,
    description: '放置カウントをリセットし、なつき度（Lv）を +1 アップ（上限5）',
    shortEffect: 'なつき度 +1',
  },
  {
    id: 'honey',
    name: 'ひらめきハチミツ',
    emoji: '🍯',
    image: '/images/items/food-honey.png',
    cost: 60,
    boostLevel: 1,
    description: 'なつき度を +1 アップ＆ごきげん状態に。とっておきの試験対策セリフを喋る',
    shortEffect: 'なつき度 +1・特別対策',
  },
  {
    id: 'pancake',
    name: 'ごほうびパンケーキ',
    emoji: '🍰',
    image: '/images/items/food-pancake.png',
    cost: 100,
    boostLevel: 2,
    description:
      'なつき度を一気に +2 アップ（上限5）！なつき度MAX（Lv.5）で3D牧場に「👑 黄金の王冠」が解放！',
    shortEffect: 'なつき度 +2・王冠狙い',
  },
] as const;

// デモ用に最初から各2個ずつ所持した状態で開始
export const INITIAL_FOOD_INVENTORY: RanchFoodInventory = {
  apple: 2,
  honey: 2,
  pancake: 2,
};

export const EMPTY_FOOD_INVENTORY: RanchFoodInventory = {
  ...INITIAL_FOOD_INVENTORY,
};

export function loadRanchFoodInventory(): RanchFoodInventory {
  if (typeof window === 'undefined') return { ...INITIAL_FOOD_INVENTORY };
  try {
    const raw = window.localStorage.getItem(RANCH_FOOD_STORAGE_KEY);
    if (!raw) return { ...INITIAL_FOOD_INVENTORY };
    const parsed = JSON.parse(raw) as Partial<Record<RanchFoodType, unknown>>;
    return {
      apple:
        typeof parsed?.apple === 'number' && Number.isFinite(parsed.apple)
          ? Math.max(0, Math.floor(parsed.apple))
          : 0,
      honey:
        typeof parsed?.honey === 'number' && Number.isFinite(parsed.honey)
          ? Math.max(0, Math.floor(parsed.honey))
          : 0,
      pancake:
        typeof parsed?.pancake === 'number' && Number.isFinite(parsed.pancake)
          ? Math.max(0, Math.floor(parsed.pancake))
          : 0,
    };
  } catch {
    return { ...EMPTY_FOOD_INVENTORY };
  }
}

export function saveRanchFoodInventory(inv: RanchFoodInventory): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RANCH_FOOD_STORAGE_KEY, JSON.stringify(inv));
    window.dispatchEvent(new Event(RANCH_FOOD_UPDATED_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function addRanchFood(
  type: RanchFoodType,
  amount = 1
): RanchFoodInventory {
  const current = loadRanchFoodInventory();
  const next: RanchFoodInventory = {
    ...current,
    [type]: Math.max(0, current[type] + amount),
  };
  saveRanchFoodInventory(next);
  return next;
}

export function consumeRanchFood(
  type: RanchFoodType
): { ok: boolean; inventory: RanchFoodInventory } {
  const current = loadRanchFoodInventory();
  if (current[type] <= 0) {
    return { ok: false, inventory: current };
  }
  const next: RanchFoodInventory = {
    ...current,
    [type]: current[type] - 1,
  };
  saveRanchFoodInventory(next);
  return { ok: true, inventory: next };
}
