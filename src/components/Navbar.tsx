'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpen, ChevronLeft } from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { playSfx } from '@/lib/sound';
import { getLeaveWarning, setLeaveDialogOpen, useNavGuard } from '@/lib/leaveGuard';

/**
 * 上部フル幅ナビゲーションは撤去し、ホーム以外（サブ画面）では
 * 左上に小さな「ホームへ戻る」ボタン 1 個だけを浮かべて表示する。
 */
export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { soundEnabled } = useAppStore();
  // バトル途中など、離れる前に確認が必要なときの警告文（null なら確認なし）
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  // オンラインのクイズ中などはボタン自体を出さない
  const { navHidden } = useNavGuard();

  // 確認画面を出している間は、バトル画面側でタイマーを止める
  useEffect(() => {
    setLeaveDialogOpen(confirmMessage !== null);
    return () => setLeaveDialogOpen(false);
  }, [confirmMessage]);

  if (pathname === '/' || navHidden) {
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
        onClick={(e) => {
          playSfx('click', soundEnabled);
          const warning = getLeaveWarning();
          if (warning) {
            e.preventDefault();
            setConfirmMessage(warning);
          }
        }}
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

      {confirmMessage && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-confirm-title"
          // ダイアログ表示中のキー入力がバトル画面（回答・次へ）に届かないようにする
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-sm rounded-2xl border-[3px] border-[#4a2c14] bg-[#F6E6CC] p-5 text-[#2d1807]">
            <h2 id="leave-confirm-title" className="text-base font-black">
              バトルを途中でやめますか？
            </h2>
            <p className="mt-2 text-sm font-bold leading-relaxed">{confirmMessage}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  playSfx('click', soundEnabled);
                  setConfirmMessage(null);
                }}
                className="rounded-xl border-2 border-[#4a2c14] bg-white px-3 py-2.5 text-sm font-black hover:bg-amber-50"
              >
                続ける
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click', soundEnabled);
                  setConfirmMessage(null);
                  router.push('/');
                }}
                className="rounded-xl border-2 border-[#4a2c14] bg-[#a62b2b] px-3 py-2.5 text-sm font-black text-amber-50 hover:bg-[#8f1d1d]"
              >
                やめてホームへ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
