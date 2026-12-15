export const ONLINE_ITEMS = {
  'item-cut2': { name: '2択カットの鋏', cost: 120 },
  'item-hint': { name: 'スライド索引ルーペ', cost: 80 },
  'item-shield': { name: '単位防衛バリア', cost: 150 },
} as const;
export type OnlineItemId = keyof typeof ONLINE_ITEMS;
export interface OnlineWallet { points: number; items: Partial<Record<OnlineItemId, number>>; /** 累計EXP（オンラインのステージクリアで獲得） */ exp: number }
/** ステージ終了時の付与記録（onlineWallets/{uid}/rewards/{roomId}）。リザルトのEXP・レベルアップ表示に使う */
export interface OnlineReward { points: number; expGained: number; expBefore: number }
export interface OnlineItemEffects { cutIndices?: number[]; hint?: string; shieldUsed?: boolean }
