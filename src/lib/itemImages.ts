// お助けアイテムの表示用の情報（アイテムIDごと）
import type { HelperItem } from '@/types';
import { INITIAL_HELPER_ITEMS } from '@/data/mockData';

// 絵。保存済みデータの icon（絵文字）より優先して表示する
export const HELPER_ITEM_IMAGES: Record<string, string> = {
  'item-cut2': '/images/item-scissors.webp',
  'item-hint': '/images/item-loupe.webp',
  'item-shield': '/images/item-shield.webp',
};

// 名前・説明は最新の定義（INITIAL_HELPER_ITEMS）を使う。
// 端末に保存された古い名前（例：2択カットの巻物）が残っていても新しい名前で表示するため
export function helperItemText(item: Pick<HelperItem, 'id' | 'name' | 'description'>): {
  name: string;
  description: string;
} {
  const latest = INITIAL_HELPER_ITEMS.find((i) => i.id === item.id);
  return { name: latest?.name ?? item.name, description: latest?.description ?? item.description };
}
