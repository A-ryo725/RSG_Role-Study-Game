'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Volume2,
  VolumeX,
  Swords,
  Sparkles,
  Home,
  LogOut,
  BookOpen,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { playSfx } from '@/lib/sound';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    profile,
    authMode,
    firebaseEnabled,
    authBusy,
    logout,
    monsters,
    soundEnabled,
    toggleSound,
  } = useAppStore();

  // バトル画面をスマホの横画面で見るときは、1段の細いバーにして画面の高さを空ける
  const compact = pathname.startsWith('/room');
  const pl = (cls: string) => (compact ? cls : '');

  const alertCount = monsters.filter(
    (m) => m.state === 'rampage' || m.state === 'gone'
  ).length;

  const navItems = [
    { href: '/', label: 'ホーム', icon: Home, match: (p: string) => p === '/' },
    {
      href: '/raid',
      label: 'レイド出撃',
      icon: Swords,
      match: (p: string) => p.startsWith('/raid') || p.startsWith('/room') || p.startsWith('/lobby'),
    },
    {
      href: '/ranch',
      label: 'ボス牧場',
      icon: Sparkles,
      badge: alertCount > 0 ? alertCount : undefined,
      match: (p: string) => p.startsWith('/ranch'),
    },
    {
      href: '/dex',
      label: 'ボス図鑑',
      icon: BookOpen,
      match: (p: string) => p.startsWith('/dex'),
    },
  ];

  return (
    <header className="rpg-wood-bar sticky top-0 z-40 text-amber-50">
      <div
        className={`mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 ${pl(
          'pl:flex-nowrap pl:gap-2 pl:px-2 pl:py-1'
        )}`}
      >
        <Link
          href="/"
          onClick={() => playSfx('click', soundEnabled)}
          className="group flex items-center gap-2.5"
        >
          <div className={`flex h-9 w-9 items-center justify-center rounded-xl border-2 ${pl('pl:h-7 pl:w-7 pl:text-sm')} border-[#f0c96d] bg-gradient-to-b from-amber-300 to-amber-500 text-lg font-black text-[#2d1807] shadow-[0_2px_0_#1c0f05] transition-transform group-hover:-translate-y-0.5`}>
            🐉
          </div>
          <div className={pl('pl:hidden')}>
            <div className="flex items-center gap-2">
              <span className="text-base font-black tracking-tight text-amber-50 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
                RSG Role-Study-Game
              </span>
            </div>
            <p className="hidden md:block text-[10px] font-bold text-amber-200/80">
              講義PDFからボス召喚 × 協力レイドバトル
            </p>
          </div>
        </Link>

        <nav className={`flex flex-wrap items-center gap-2 ${pl('pl:flex-nowrap pl:gap-1.5')}`}>
          {navItems.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => playSfx('click', soundEnabled)}
                className={`relative flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-1.5 text-xs font-black transition-all ${pl(
                  'pl:gap-1 pl:px-2 pl:py-1 pl:text-[11px]'
                )} ${
                  active
                    ? 'border-[#fff2c2] bg-gradient-to-b from-amber-300 to-amber-500 text-[#2d1807] shadow-[0_3px_0_#1c0f05] -translate-y-0.5'
                    : 'border-[#9e7738] bg-[#4b2d16]/85 text-amber-100 hover:bg-[#5f391d]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#2d1807] bg-rose-500 px-1 text-[10px] font-black text-white">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <span
            className={`hidden md:inline-block rounded-lg border-2 px-2.5 py-1 text-[11px] font-black ${pl('pl:!hidden')} ${
              authMode === 'account'
                ? 'border-[#f0c96d] bg-[#2a5c36] text-amber-100'
                : 'border-[#9e7738] bg-[#3a2414] text-amber-200/90'
            }`}
            title={
              authMode === 'account'
                ? '認証済み。牧場データはこのブラウザ内に保存'
                : 'ゲスト利用中（ログアウトでリセット）'
            }
          >
            {authMode === 'account'
              ? firebaseEnabled
                ? '✓ 認証済み'
                : '💾 デモ保存'
              : '👤 ゲスト'}
          </span>

          <Link
            href="/?modal=shop"
            onClick={() => playSfx('click', soundEnabled)}
            title="単位Pt 交換所を開く"
            className={`hidden sm:flex items-center gap-1.5 rounded-full border-2 border-[#f0c96d] ${pl('pl:!hidden')} bg-[#1e1209]/90 px-3 py-1 text-xs font-black text-amber-300 shadow-[inset_0_1px_3px_rgba(0,0,0,0.8)] transition-all hover:-translate-y-0.5 hover:brightness-110`}
          >
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[10px] text-[#2d1807]">
              G
            </span>
            <span>{profile.unitPoints.toLocaleString()} 単位Pt</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              toggleSound();
              playSfx('click', !soundEnabled);
            }}
            className={`flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-xs font-black transition-colors ${
              soundEnabled
                ? 'border-[#f0c96d] bg-[#315b75] text-amber-50'
                : 'border-[#7c5c2d] bg-[#332012] text-amber-200/70'
            }`}
            title="効果音の切り替え"
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden lg:inline">
              {soundEnabled ? '音ON' : '音OFF'}
            </span>
          </button>

          <button
            type="button"
            disabled={authBusy}
            onClick={async () => {
              playSfx('click', soundEnabled);
              const result = await logout();
              if (result.ok) router.push('/');
            }}
            className="flex items-center gap-1 rounded-xl border-2 border-[#f0c96d] bg-gradient-to-b from-[#b4302b] to-[#7c1919] px-2.5 py-1.5 text-xs font-black text-amber-50 hover:brightness-110"
            title="ログアウトしてログイン画面に戻る"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className={`hidden sm:inline ${pl('pl:!hidden')}`}>ログアウト</span>
          </button>
        </div>
      </div>
    </header>
  );
}
