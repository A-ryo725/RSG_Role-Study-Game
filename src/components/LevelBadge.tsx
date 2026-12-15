'use client';
import { levelFromExp } from '@/lib/level';

/** 名前の横に出すレベル表示（例：Lv.5） */
export function LevelBadge({ exp, className = '' }: { exp: number; className?: string }) {
  const { level, currentExp, nextExp } = levelFromExp(exp);
  const title = nextExp > 0 ? `EXP ${currentExp} / ${nextExp}（次のレベルまで ${nextExp - currentExp}）` : '最大レベル';
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border border-[#a88240] bg-[#2a170a] px-1.5 py-0.5 text-[11px] font-black text-amber-300 ${className}`}
      title={title}
      aria-label={`レベル${level}`}
    >
      Lv.{level}
    </span>
  );
}
