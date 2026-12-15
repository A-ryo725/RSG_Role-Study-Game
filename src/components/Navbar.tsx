'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, ChevronLeft } from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { playSfx } from '@/lib/sound';

/**
 * 上部フル幅ナビゲーションは撤去し、ホーム以外（サブ画面）では
 * 左上に小さな「ホームへ戻る」ボタン 1 個だけを浮かべて表示する。
 */
export function Navbar() {
  const pathname = usePathname();
  const { soundEnabled } = useAppStore();

  if (pathname === '/') {
    return null;
  }

  const isRanch = pathname.startsWith('/ranch');

  return (
    <div
      data-navbar="true"
      className={`pointer-events-none fixed left-3 z-40 flex items-center gap-2 pl:left-1.5 ${
        // 牧場では上部の切替バーを無くしたので、少し下げて空や看板と間を取る
        isRanch ? 'top-5 pl:top-3' : 'top-3 pl:top-1.5'
      }`}
    >
      <Link
        href="/"
        onClick={() => playSfx('click', soundEnabled)}
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border-2 border-[#f0c96d] bg-[#3a2211]/95 px-3 py-1.5 text-xs font-black text-amber-100 pl:gap-1 pl:px-2 pl:py-1 pl:text-[11px] shadow-[0_3px_0_#1c0f05] backdrop-blur-sm transition-transform hover:-translate-y-0.5 hover:bg-[#4e2f18]"
        aria-label="ホームへ戻る"
      >
        <ChevronLeft className="h-4 w-4 text-amber-300" />
        <span>ホーム</span>
      </Link>

      {isRanch && (
        <Link
          href="/dex"
          onClick={() => playSfx('click', soundEnabled)}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border-2 border-[#f0c96d] bg-[#3a2211]/95 px-3 py-1.5 text-xs font-black text-amber-100 pl:gap-1 pl:px-2 pl:py-1 pl:text-[11px] shadow-[0_3px_0_#1c0f05] backdrop-blur-sm transition-transform hover:-translate-y-0.5 hover:bg-[#4e2f18]"
          aria-label="ボス図鑑を開く"
        >
          <BookOpen className="h-3.5 w-3.5 text-amber-300" />
          <span>ボス図鑑</span>
        </Link>
      )}
    </div>
  );
}
