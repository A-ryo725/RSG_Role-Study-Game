'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Sparkles } from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { AuthForm } from '@/components/AuthForm';
import { playSfx } from '@/lib/sound';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    hydrated,
    isLoggedIn,
    loginAsGuest,
    authBusy,
    authError,
    firebaseEnabled,
    soundEnabled,
  } = useAppStore();
  const [guestError, setGuestError] = useState<string | null>(null);

  if (hydrated && isLoggedIn) {
    return (
      <>
        {authError && (
          <p
            role="alert"
            className="border border-rose-700 bg-rose-100 p-3 text-sm font-bold text-rose-900"
          >
            {authError}
          </p>
        )}
        {children}
      </>
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-4">
      <Image
        src="/images/bg-home-fantasy.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        quality={78}
        className="pointer-events-none select-none object-cover"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-slate-900/30 to-slate-950/60" />

      {!hydrated ? (
        <div
          className="rpg-parchment relative z-10 px-6 py-4 text-sm font-black"
          role="status"
        >
          🐉 冒険の準備を整えています...
        </div>
      ) : (
        <div className="relative z-10 w-full max-w-md space-y-3">
          {/* タイトルロゴプレート（スリム化） */}
          <div className="rpg-wood-panel px-4 py-3 text-center text-amber-50">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[#f0c96d] bg-gradient-to-b from-amber-300 to-amber-500 text-2xl shadow-[0_2px_0_#1c0f05]">
              🐉
            </div>
            <h1 className="mt-1.5 text-xl font-black tracking-tight text-amber-100 drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)]">
              RSG Role-Study-Game
            </h1>
            <p className="mt-0.5 text-[11px] font-bold text-amber-200/90">
              冒険者ギルド受付 ── 牧場のモンスターや単位Ptを保存できます
            </p>
          </div>
          {/* 羊皮紙ログインカード */}
          <div className="rpg-parchment space-y-3 p-4 sm:p-5">
            {process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true' && (
              <p
                role="status"
                className="rounded-lg border border-sky-600 bg-sky-50 p-2.5 text-xs font-bold text-sky-950"
              >
                ローカル確認用です。Emulator再起動後はゲストで入り直し、新しいルームを作成してください。
              </p>
            )}

            {/* 最優先アクション：ゲストで今すぐ始める */}
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                playSfx('click', soundEnabled);
                setGuestError(null);
                const result = await loginAsGuest();
                if (!result.ok) {
                  playSfx('wrong', soundEnabled);
                  setGuestError(result.error || 'ゲスト参加に失敗しました。');
                }
              }}
              className="rpg-btn-gold flex w-full items-center justify-center gap-2 py-2.5 text-sm font-black disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {authBusy ? '処理中…' : 'ゲストで今すぐ始める（入力なし）'}
            </button>

            {guestError && (
              <p role="alert" className="text-xs font-bold text-rose-800">
                {guestError}
              </p>
            )}

            <div className="flex items-center gap-2.5">
              <div className="h-0.5 flex-1 bg-[#c5a467]" />
              <span className="shrink-0 text-[11px] font-black text-[#694322]">
                または アカウントでデータを保存して始める
              </span>
              <div className="h-0.5 flex-1 bg-[#c5a467]" />
            </div>

            <AuthForm />

            <p className="text-center text-[11px] font-bold text-[#694322]">
              {firebaseEnabled
                ? '※ ゲストも同ブラウザなら再開可。残したい場合はホームから正式登録できます'
                : '※ 本名や学籍番号は入れず、ニックネームだけで遊べます'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
