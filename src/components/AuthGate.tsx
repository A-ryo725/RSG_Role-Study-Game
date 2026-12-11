'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Sparkles } from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { AuthForm } from '@/components/AuthForm';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    hydrated,
    isLoggedIn,
    loginAsGuest,
    authBusy,
    authError,
    firebaseEnabled,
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-8">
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
        <div className="relative z-10 w-full max-w-md space-y-4">
          <div className="rpg-wood-panel px-5 py-4 text-center text-amber-50">
            <div className="text-4xl">🐉</div>
            <h1 className="mt-2.5 text-2xl font-black tracking-tight text-amber-100">
              単位防衛スライド・レイド
            </h1>
            <p className="mt-1 text-xs font-bold text-amber-200/90">
              冒険者ギルド受付
            </p>
          </div>
          <div className="rpg-parchment space-y-4 p-6">
            {process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true' && <p role="status" className="rounded-lg border border-sky-600 bg-sky-50 p-3 text-xs font-bold text-sky-950">
              ローカル確認用です。Emulator再起動後はゲストで入り直し、新しいルームを作成してください。
            </p>}
            <AuthForm />
            <div className="flex items-center gap-3">
              <div className="h-0.5 flex-1 bg-[#c5a467]" />
              <span className="text-xs font-black">または</span>
              <div className="h-0.5 flex-1 bg-[#c5a467]" />
            </div>
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                setGuestError(null);
                const result = await loginAsGuest();
                if (!result.ok)
                  setGuestError(result.error || 'ゲスト参加に失敗しました。');
              }}
              className="rpg-btn-gold flex w-full items-center justify-center gap-2 py-3 text-sm font-black disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {authBusy ? '処理中…' : 'ゲストで今すぐ始める（入力なし）'}
            </button>
            {guestError && (
              <p role="alert" className="text-xs font-bold text-rose-800">
                {guestError}
              </p>
            )}
            <p className="text-xs font-bold text-[#694322]">
              {firebaseEnabled
                ? 'ゲストも同じブラウザでは再開できます。ログアウト後は復帰できないため、残したい場合はホームから正式登録してください。'
                : 'デモのゲストデータはログアウトやタブを閉じると引き継げません。'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
