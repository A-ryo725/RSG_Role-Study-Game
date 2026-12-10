'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { LogIn, Sparkles, User } from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { playSfx } from '@/lib/sound';

const DEFAULT_AUTH_PASS = 'default-pass';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    hydrated,
    isLoggedIn,
    loginWithCredentials,
    loginAsGuest,
    soundEnabled,
  } = useAppStore();

  const [nickname, setNickname] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!hydrated) {
    return (
      <div className="relative flex h-screen items-center justify-center overflow-hidden px-4">
        <Image
          src="/images/bg-home-fantasy.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          quality={78}
          className="pointer-events-none select-none object-cover"
        />
        <div className="rpg-parchment relative z-10 px-6 py-4 text-sm font-black">
          🐉 冒険の準備を整えています...
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    const handleAccountSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      setErrorMsg(null);
      const res = loginWithCredentials(nickname, DEFAULT_AUTH_PASS);
      if (!res.ok) {
        playSfx('wrong', soundEnabled);
        setErrorMsg(res.error || 'ログインに失敗しました。');
        return;
      }
      playSfx('correct', soundEnabled);
    };

    const handleGuestStart = () => {
      playSfx('click', soundEnabled);
      loginAsGuest();
    };

    return (
      <div className="relative flex h-screen items-center justify-center overflow-hidden px-4 py-3">
        <Image
          src="/images/bg-home-fantasy.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          quality={78}
          className="pointer-events-none select-none object-cover"
        />
        {/* 背景を少し落ち着かせるオーバーレイ */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-slate-900/30 to-slate-950/60" />

        <div className="relative z-10 w-full max-w-md space-y-3">
          {/* タイトルロゴプレート（スリム化） */}
          <div className="rpg-wood-panel px-4 py-3 text-center text-amber-50">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[#f0c96d] bg-gradient-to-b from-amber-300 to-amber-500 text-2xl shadow-[0_2px_0_#1c0f05]">
              🐉
            </div>
            <h1 className="mt-1.5 text-xl font-black tracking-tight text-amber-100 drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)]">
              単位防衛スライド・レイド
            </h1>
            <p className="mt-0.5 text-[11px] font-bold text-amber-200/90">
              冒険者ギルド受付 ── 牧場のモンスターや単位Ptを保存できます
            </p>
          </div>

          {/* 羊皮紙ログインカード（1画面コンパクト） */}
          <div className="rpg-parchment space-y-3 p-4 sm:p-5">
            {/* 最優先アクション：ゲストで今すぐ始める */}
            <button
              type="button"
              onClick={handleGuestStart}
              className="rpg-btn-gold flex w-full items-center justify-center gap-2 py-2.5 text-sm font-black"
            >
              <Sparkles className="h-4 w-4" />
              ゲストで今すぐ始める（入力なし）
            </button>

            <div className="flex items-center gap-2.5">
              <div className="h-0.5 flex-1 bg-[#c5a467]" />
              <span className="shrink-0 text-[11px] font-black text-[#694322]">
                または ニックネームでデータを保存して始める
              </span>
              <div className="h-0.5 flex-1 bg-[#c5a467]" />
            </div>

            {/* ニックネームのみで開始・復元するフォーム */}
            <form onSubmit={handleAccountSubmit} className="space-y-2.5">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-black text-[#3a210d]">
                  <User className="h-3.5 w-3.5" />
                  ニックネーム（冒険者名）
                </label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  maxLength={16}
                  placeholder="例: ドラゴン防衛隊"
                  className="w-full rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-3.5 py-2 text-sm font-black text-[#2d1807] outline-none focus:border-[#b45309] focus:bg-white"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl border-2 border-rose-700 bg-rose-100 px-3 py-1.5 text-xs font-black text-rose-800">
                  ⚠️ {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className="rpg-btn-crimson flex w-full items-center justify-center gap-2 py-2.5 text-sm font-black"
              >
                <LogIn className="h-4 w-4" />
                この名前で始める（データ保存）
              </button>
            </form>

            <p className="text-center text-[11px] font-bold text-[#694322]">
              ※ 本名や学籍番号は入れず、ニックネームだけで遊べます
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
