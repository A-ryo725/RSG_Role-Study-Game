export const ONLINE_ITEMS = {
  'item-cut2': { name: '2択カットの鋏', cost: 120 },
  'item-hint': { name: 'スライド索引ルーペ', cost: 80 },
  'item-shield': { name: '単位防衛バリア', cost: 150 },
} as const;
export type OnlineItemId = keyof typeof ONLINE_ITEMS;
export interface OnlineWallet { points: number; items: Partial<Record<OnlineItemId, number>> }
export interface OnlineItemEffects { cutIndices?: number[]; hint?: string; shieldUsed?: boolean }
