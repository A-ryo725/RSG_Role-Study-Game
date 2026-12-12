/** プレイヤーアイコン（絵文字＋背景色）の候補と、保存値の補正。 */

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
