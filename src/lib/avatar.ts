/** プレイヤーアイコンの背景色候補・カスタム画像変換・保存値の補正。 */

/** 既存の単体テスト互換のために保持 */
export const AVATAR_EMOJIS = [
  '🧑‍🎓',
  '🧙',
  '🦸',
  '🥷',
  '🧝',
  '🤖',
  '🐱',
  '🐶',
  '🦊',
  '🐼',
  '🐉',
  '🦉',
] as const;

/** 背景色（グラデーションの上・下） */
export const AVATAR_COLORS = [
  { id: 'sky', from: '#7dd3fc', to: '#0ea5e9' },
  { id: 'rose', from: '#fda4af', to: '#e11d48' },
  { id: 'amber', from: '#fde68a', to: '#f59e0b' },
  { id: 'emerald', from: '#6ee7b7', to: '#059669' },
  { id: 'violet', from: '#c4b5fd', to: '#7c3aed' },
  { id: 'slate', from: '#cbd5e1', to: '#475569' },
] as const;

export type AvatarColorId = (typeof AVATAR_COLORS)[number]['id'];

export const DEFAULT_AVATAR_EMOJI = AVATAR_EMOJIS[0];
export const DEFAULT_AVATAR_COLOR: AvatarColorId = 'sky';
export const MAX_AVATAR_DATA_URL_LENGTH = 120_000;
const MAX_SOURCE_IMAGE_BYTES = 5 * 1024 * 1024;

/** 保存値が候補にないとき（古いデータ・壊れた値）は既定のアイコンに戻す */
export function resolveAvatar(emoji?: string, colorId?: string) {
  const safeEmoji = (AVATAR_EMOJIS as readonly string[]).includes(emoji ?? '')
    ? (emoji as string)
    : DEFAULT_AVATAR_EMOJI;
  const color =
    AVATAR_COLORS.find((c) => c.id === colorId) ??
    AVATAR_COLORS.find((c) => c.id === DEFAULT_AVATAR_COLOR)!;
  return { emoji: safeEmoji, color };
}

/** 保存済みカスタム画像（Data URL）の安全性を検証する */
export function resolveAvatarImage(image?: string | null): string | null {
  if (typeof image !== 'string') return null;
  if (image.length === 0 || image.length > MAX_AVATAR_DATA_URL_LENGTH) return null;
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(image)) {
    return null;
  }
  return image;
}

/** 選択された画像ファイルを 128x128 の正方形アイコン（軽量 Data URL）に変換する */
export async function resizeAvatarImageFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('PNG / JPG / WebP 形式の画像ファイルを選んでください。');
  }
  if (file.size === 0 || file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error('画像サイズは 5MB 以下にしてください。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('画像を読み込めませんでした。'));
      el.src = objectUrl;
    });

    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('画像の変換に失敗しました。');
    }

    const srcMin = Math.min(img.naturalWidth || size, img.naturalHeight || size);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || size) - srcMin) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || size) - srcMin) / 2));
    ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, size, size);

    let dataUrl = canvas.toDataURL('image/webp', 0.85);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (!resolveAvatarImage(dataUrl)) {
      throw new Error('変換後の画像サイズが大きすぎます。別の画像をお試しください。');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
