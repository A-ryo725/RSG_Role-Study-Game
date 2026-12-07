import React from 'react';
import { GraduationCap, Shield, Sword, Wand2 } from 'lucide-react';

// 仲間のアイコン。絵文字ではなく線画アイコンで統一する
// （PlayerState.avatarEmoji は他画面でも使うため型は変えず、ここで読み替える）
const ICONS: Record<string, typeof Sword> = {
  '⚔️': Sword,
  '🪄': Wand2,
  '🛡️': Shield,
};

export function PartyIcon({ emoji, className }: { emoji: string; className?: string }) {
  const Icon = ICONS[emoji] ?? GraduationCap;
  return <Icon className={className} aria-hidden="true" />;
}
