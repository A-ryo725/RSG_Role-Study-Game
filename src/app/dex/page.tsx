'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  BookOpen,
  Eye,
  EyeOff,
  Lock,
  ScrollText,
  Sparkles,
  Star,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { ranchHref, useRanchOverview } from '@/lib/firebase/useOnlineRanch';
import { BOSS_THEMES, getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { BossStyle, RanchMonster } from '@/types';

// 3D表示（WebGL）はブラウザでだけ読み込む
const DexModelViewer = dynamic(
  () =>
    import('@/components/three/DexModelViewer').then(
      (mod) => mod.DexModelViewer
    ),
  { ssr: false }
);

const BOSS_ORDER: BossStyle[] = ['dragon', 'golem', 'ghost', 'slime'];

interface DexEntry {
  style: BossStyle;
  unlocked: boolean;
  totalDefeatCount: number;
  maxLeitnerBox: number;
  keyPoints: string[];
  lectures: { title: string; href: string }[];
  primaryMonster: RanchMonster | null;
}

export default function BossDexPage() {
  const { monsters: localMonsters, soundEnabled } = useAppStore();
  // オンライン対戦で倒したボスは Firestore の牧場に入るので、ローカルの牧場と合わせて図鑑に出す
  // ストア側でも合流させるため、同じIDはローカル側を優先して重複を除く
  const { online: onlineMonsters, notice } = useRanchOverview();
  const monsters = useMemo(() => {
    const localIds = new Set(localMonsters.map((m) => m.id));
    return [...localMonsters, ...onlineMonsters.filter((m) => !localIds.has(m.id))];
  }, [localMonsters, onlineMonsters]);

  // デモ発表用：ONにすると後ろ2体（ghost, slime）を未討伐シルエット表示にする
  const [demoHideLastTwo, setDemoHideLastTwo] = useState(false);

  // 詳細モーダル用ステート
  const [selectedStyle, setSelectedStyle] = useState<BossStyle | null>(null);
  const [viewForm, setViewForm] = useState<'boss' | 'chibi'>('boss');

  const dexEntries: DexEntry[] = useMemo(() => {
    return BOSS_ORDER.map((style, idx) => {
      const matched = monsters.filter((m) => m.style === style);
      const isForceLocked = demoHideLastTwo && idx >= 2;
      const unlocked = matched.length > 0 && !isForceLocked;

      const totalDefeatCount = matched.reduce((sum, m) => sum + m.defeatCount, 0);
      const maxLeitnerBox = matched.reduce(
        (max, m) => Math.max(max, m.leitnerBox),
        0
      );
      const keyPoints = Array.from(
        new Set(matched.flatMap((m) => m.keyPoints))
      );
      const lectures = matched.map((m) => ({
        title: m.lectureTitle || m.name,
        href: ranchHref(m.id),
      }));

      return {
        style,
        unlocked,
        totalDefeatCount,
        maxLeitnerBox,
        keyPoints,
        lectures,
        primaryMonster: matched[0] ?? null,
      };
    });
  }, [monsters, demoHideLastTwo]);

  const unlockedCount = dexEntries.filter((e) => e.unlocked).length;

  const activeEntry = useMemo(
    () =>
      selectedStyle
        ? dexEntries.find((e) => e.style === selectedStyle && e.unlocked) ?? null
        : null,
    [dexEntries, selectedStyle]
  );

  // 詳細ウィンドウを開いている間は、後ろのページをスクロールさせない
  useEffect(() => {
    if (!activeEntry) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [activeEntry]);

  const [showCrownInDex, setShowCrownInDex] = useState(true);

  const handleOpenDetail = (entry: DexEntry) => {
    if (!entry.unlocked) {
      playSfx('wrong', soundEnabled);
      return;
    }
    playSfx('click', soundEnabled);
    setSelectedStyle(entry.style);
    setViewForm('boss');
    setShowCrownInDex(true);
  };

  const handleToggleDemoLock = () => {
    playSfx('click', soundEnabled);
    setDemoHideLastTwo((prev) => {
      const next = !prev;
      if (next && (selectedStyle === 'ghost' || selectedStyle === 'slime')) {
        setSelectedStyle(null);
      }
      return next;
    });
  };

  const handleToggleForm = (nextForm?: 'boss' | 'chibi') => {
    playSfx('stamp', soundEnabled);
    setViewForm((prev) => nextForm ?? (prev === 'boss' ? 'chibi' : 'boss'));
  };

  return (
    <div className="flat-ui relative min-h-screen overflow-hidden px-4 pb-4 pt-14">
      <Image
        src="/images/bg-home-fantasy.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        quality={78}
        className="pointer-events-none select-none object-cover"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/55 via-slate-950/30 to-slate-950/70" />

      <div className="relative z-10 mx-auto max-w-7xl space-y-3">
        {/* 上部ウッドヘッダー ＋ 図鑑進捗 ＋ デモ切替スイッチ */}
        <div className="rpg-wood-panel flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-amber-50">
          <div className="flex items-start gap-3">
            <div className="rpg-medallion flex h-12 w-12 shrink-0 items-center justify-center text-amber-300">
              <BookOpen className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black text-amber-100 sm:text-2xl">
                  ボス図鑑
                </h1>
                <span className="rpg-ribbon-crimson rounded-full px-3 py-0.5 text-xs font-black text-amber-100">
                  解放済み {unlockedCount} / {BOSS_ORDER.length} 体
                </span>
              </div>
              <p className="mt-1 text-xs font-bold text-amber-200/85">
                討伐した講義ボスの記録と重要キーワードを閲覧できます。
                {notice && <span role="status" className="block text-amber-200">{notice}</span>}
              </p>
            </div>
          </div>

          {/* デモ発表用：未討伐枠デモ表示スイッチ */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={demoHideLastTwo}
              onClick={handleToggleDemoLock}
              className={`flex items-center gap-2.5 rounded-xl border-2 px-3.5 py-2 text-xs font-black transition-all ${
                demoHideLastTwo
                  ? 'border-amber-200 bg-rose-700 text-amber-50 shadow-[0_3px_0_#2b0b0b]'
                  : 'border-[#a88240] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
              }`}
            >
              {demoHideLastTwo ? (
                <EyeOff className="h-4 w-4 text-amber-200" />
              ) : (
                <Eye className="h-4 w-4 text-amber-300" />
              )}
              <span>未討伐枠デモ表示</span>
              <span
                className={`relative inline-flex h-5 w-9 items-center rounded-full border border-[#2d1807] transition-colors ${
                  demoHideLastTwo ? 'bg-amber-400' : 'bg-[#1e1209]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                    demoHideLastTwo ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* 全4種ボスカードグリッド */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {dexEntries.map((entry, idx) => {
            const theme = BOSS_THEMES[entry.style];
            const assets = getBossAssetUrls(entry.style);

            return (
              <div key={entry.style} className="rpg-wood-panel flex flex-col p-2.5">
                <button
                  type="button"
                  onClick={() => handleOpenDetail(entry)}
                  className={`rpg-parchment group flex h-full w-full flex-col justify-between p-3 text-left transition-transform ${
                    entry.unlocked
                      ? 'cursor-pointer hover:-translate-y-1'
                      : 'cursor-not-allowed opacity-95'
                  }`}
                >
                  <div>
                    {/* カード上段：No. & 属性/科目バッジ */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg border-2 border-[#4a2c14] bg-[#2a170a] px-2 py-0.5 text-[11px] font-black text-amber-200">
                        No.0{idx + 1}
                      </span>
                      {entry.unlocked ? (
                        <span
                          className={`rounded-lg border border-[#2d1807] px-2 py-0.5 text-[10px] font-black ${theme.badgeBgClass}`}
                        >
                          {theme.attributeLabel}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 rounded-lg border border-slate-500 bg-slate-700 px-2 py-0.5 text-[10px] font-black text-slate-200">
                          <Lock className="h-3 w-3" />
                          未討伐
                        </span>
                      )}
                    </div>

                    {/* ボスビジュアル枠 */}
                    <div
                      className={`relative mt-2 flex h-40 w-full items-center justify-center overflow-hidden rounded-xl border-2 border-[#5c3a21] ${
                        entry.unlocked
                          ? 'bg-gradient-to-b from-[#2b180c] via-[#3f2412] to-[#241308]'
                          : 'bg-gradient-to-b from-slate-800 to-slate-950'
                      }`}
                    >
                      {entry.unlocked && (
                        <Image
                          src={assets.bgDungeon}
                          alt=""
                          fill
                          sizes="(max-width: 640px) 100vw, 25vw"
                          className="pointer-events-none select-none object-cover opacity-35 transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                      {/* ボスの3Dモデル（カードのクリックを邪魔しないよう操作はなし） */}
                      <div
                        role="img"
                        aria-label={entry.unlocked ? theme.bossName : '未討伐のボス'}
                        className={`pointer-events-none relative z-10 h-40 w-full transition-transform duration-200 ${
                          entry.unlocked
                            ? `${theme.glowShadow} group-hover:scale-105`
                            : 'opacity-75'
                        }`}
                      >
                        <DexModelViewer
                          style={entry.style}
                          form="boss"
                          silhouette={!entry.unlocked}
                        />
                      </div>

                      {/* 解放済みなら右下に浄化後ちびアイコンを添える（Lv.5 MAXなら王冠付き） */}
                      {entry.unlocked ? (
                        <div className="absolute bottom-2 right-2 z-20 flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#f0c96d] bg-[#fffaf0]/95 p-1 shadow-[0_2px_0_#1c0f05]">
                          {entry.maxLeitnerBox >= 5 && (
                            <span
                              title="なつき度MAX・黄金の王冠解放済み"
                              className="absolute -right-1.5 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-[#4a2c14] bg-amber-300 text-[11px] shadow"
                            >
                              👑
                            </span>
                          )}
                          <Image
                            src={assets.chibi}
                            alt={theme.chibiName}
                            width={36}
                            height={36}
                            className="h-9 w-9 object-contain"
                          />
                        </div>
                      ) : (
                        <div className="absolute inset-0 z-20 flex items-center justify-center">
                          <span className="rounded-full border-2 border-slate-500 bg-slate-900/80 px-3 py-1 text-xs font-black tracking-widest text-slate-300">
                            ？？？
                          </span>
                        </div>
                      )}
                    </div>

                    {/* ボス名・科目 */}
                    <div className="mt-2">
                      <div className="text-[11px] font-black text-[#8f1d1d]">
                        {entry.unlocked
                          ? `${theme.subjectLabel} / ${theme.bossTitle}`
                          : '未知の講義科目'}
                      </div>
                      <h2 className="mt-0.5 text-base font-black leading-snug text-[#2d1807]">
                        {entry.unlocked ? theme.bossName : '？？？'}
                      </h2>
                      <p className="mt-0.5 text-xs font-bold text-[#694322]">
                        {entry.unlocked
                          ? `浄化後：${entry.primaryMonster?.name || theme.chibiName}`
                          : 'レイドで討伐すると図鑑が解放されます'}
                      </p>
                    </div>
                  </div>

                  {/* カード下段：討伐回数・定着Lv or 未解放メッセージ */}
                  <div className="mt-3 border-t-2 border-[#c5a467] pt-2.5">
                    {entry.unlocked ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2 text-center">
                          <div className="rounded-lg border-2 border-[#7c4d21] bg-[#fffaf0] px-2 py-1.5">
                            <div className="text-[10px] font-black text-[#78350f]">
                              討伐回数
                            </div>
                            <div className="text-sm font-black text-[#8f1d1d]">
                              {entry.totalDefeatCount} 回
                            </div>
                          </div>
                          <div className="rounded-lg border-2 border-[#7c4d21] bg-[#fffaf0] px-2 py-1.5">
                            <div className="text-[10px] font-black text-[#78350f]">
                              定着Lv
                            </div>
                            <div className="text-sm font-black text-emerald-800">
                              Lv.{entry.maxLeitnerBox} / 5
                              {entry.maxLeitnerBox >= 5 && (
                                <span className="ml-1" title="黄金の王冠解放済み">
                                  👑
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="rpg-btn-gold py-1.5 text-center text-xs font-black">
                          詳細を見る →
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#8c6b3f] bg-[#e9d7ad]/70 px-3 py-2.5 text-center text-[11px] font-black text-[#5c3a21]">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span>未討伐シルエット</span>
                        <div className="mt-0.5 w-full text-[10px] font-bold text-[#694322]">
                          レイドバトルで勝利して記録しよう
                        </div>
                      </div>
                    )}
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {/* 右下：レイドへの導線 */}
        <div className="flex justify-end">
          <Link
            href="/raid"
            onClick={() => playSfx('click', soundEnabled)}
            className="rpg-btn-crimson inline-flex items-center gap-2 px-5 py-2.5 text-xs font-black"
          >
            <Swords className="h-4 w-4 text-amber-200" />
            レイドで新ボスに挑む
          </Link>
        </div>
      </div>

      {/* ========================================= */}
      {/* 詳細モーダル（ボス姿 ⇄ ゆるキャラ姿 切替） */}
      {/* ========================================= */}
      {activeEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setSelectedStyle(null)}
        >
          <div
            className="rpg-wood-panel w-full max-w-4xl p-2.5 max-md:max-h-[92vh] max-md:overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const theme = BOSS_THEMES[activeEntry.style];
              const assets = getBossAssetUrls(activeEntry.style);
              const isBossView = viewForm === 'boss';
              const hasCrown = activeEntry.maxLeitnerBox >= 5;
              const displayCrown = !isBossView && hasCrown && showCrownInDex;

              return (
                <div className="rpg-parchment p-4 sm:px-5">
                  {/* モーダルヘッダー */}
                  <div className="flex items-start justify-between gap-3 border-b-2 border-[#c5a467] pb-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-lg border border-[#2d1807] px-2.5 py-0.5 text-[11px] font-black ${theme.badgeBgClass}`}
                        >
                          {theme.attributeLabel}
                        </span>
                        <span className="text-xs font-black text-[#8f1d1d]">
                          科目：{theme.subjectLabel} / {theme.bossTitle}
                        </span>
                      </div>
                      <h2 className="mt-0.5 text-xl font-black text-[#2d1807]">
                        {isBossView
                          ? theme.bossName
                          : displayCrown
                          ? `👑 ${activeEntry.primaryMonster?.name || theme.chibiName}（王冠解放）`
                          : `${activeEntry.primaryMonster?.name || theme.chibiName}（浄化後）`}
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click', soundEnabled);
                        setSelectedStyle(null);
                      }}
                      className="rounded-lg border-2 border-[#4a2c14] bg-white p-1.5 text-[#2d1807] hover:bg-amber-100"
                      aria-label="モーダルを閉じる"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 grid gap-4 md:grid-cols-12">
                    {/* 左：姿プレビュー＆切替ボタン */}
                    <div className="flex flex-col space-y-2.5 md:col-span-5">
                      <div
                        className={`relative flex h-60 w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-[3px] border-[#4a2c14] shadow-[inset_0_2px_10px_rgba(0,0,0,0.45)] ${
                          isBossView
                            ? 'bg-slate-900'
                            : 'bg-gradient-to-b from-sky-200 via-emerald-100 to-emerald-200'
                        }`}
                      >
                        {isBossView ? (
                          <Image
                            src={assets.bgDungeon}
                            alt=""
                            fill
                            sizes="(max-width: 768px) 100vw, 40vw"
                            className="pointer-events-none select-none object-cover opacity-50"
                          />
                        ) : (
                          <div className="rpg-magic-ring pointer-events-none absolute bottom-5 h-10 w-40" />
                        )}

                        <span
                          className={`absolute left-3 top-3 z-20 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-black ${
                            isBossView
                              ? 'border-amber-300 bg-rose-700 text-amber-100'
                              : displayCrown
                              ? 'border-[#4a2c14] bg-gradient-to-r from-amber-300 to-yellow-200 text-[#2d1807] shadow'
                              : 'border-[#4a2c14] bg-amber-300 text-[#2d1807]'
                          }`}
                        >
                          {isBossView
                            ? 'ボス姿'
                            : displayCrown
                            ? '👑 王冠ゆるキャラ姿'
                            : '浄化後のゆるキャラ姿'}
                        </span>

                        {!isBossView && hasCrown && (
                          <button
                            type="button"
                            onClick={() => {
                              playSfx('click', soundEnabled);
                              setShowCrownInDex((prev) => !prev);
                            }}
                            className={`absolute right-3 top-3 z-20 rounded-full border-2 px-2.5 py-0.5 text-[10px] font-black shadow transition-all active:translate-y-0.5 ${
                              showCrownInDex
                                ? 'border-[#4a2c14] bg-amber-300 text-[#2d1807] hover:bg-amber-200'
                                : 'border-[#7c4d21] bg-white/90 text-[#5c3a21] hover:bg-amber-50'
                            }`}
                          >
                            👑 王冠 {showCrownInDex ? 'ON' : 'OFF'}
                          </button>
                        )}

                        {/* 3Dモデル：ゆっくり回り、ドラッグで向きを変えられる */}
                        <div
                          role="img"
                          aria-label={isBossView ? theme.bossName : theme.chibiName}
                          className={`relative z-10 h-full w-full cursor-grab active:cursor-grabbing ${
                            isBossView
                              ? theme.glowShadow
                              : 'drop-shadow-[0_10px_12px_rgba(15,23,42,0.4)]'
                          }`}
                        >
                          <DexModelViewer
                            key={`${viewForm}-${displayCrown ? 'crown' : 'plain'}`}
                            style={activeEntry.style}
                            form={viewForm}
                            crowned={displayCrown}
                            interactive
                          />
                        </div>
                        {/* 回せることを示す目印（飾り）：左上・右上へ向かうカーブの矢印 */}
                        <svg
                          aria-hidden
                          viewBox="0 0 100 56"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={5.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="pointer-events-none absolute bottom-2 right-3 z-20 h-5 w-9 text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
                        >
                          <path d="M40 50 C 24 49, 14 36, 11 10" />
                          <path d="M3 18 L 11 8 L 22 14" />
                          <path d="M60 50 C 76 44, 86 32, 89 10" />
                          <path d="M79 15 L 89 8 L 97 18" />
                        </svg>
                      </div>

                      {/* 2択タブ */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleForm('boss')}
                          className={`rounded-xl border-2 px-2 py-2 text-xs font-black transition-all ${
                            isBossView
                              ? 'border-[#f0c96d] bg-gradient-to-b from-[#b4302b] to-[#7c1919] text-amber-50 shadow-[0_3px_0_#2b0b0b]'
                              : 'border-[#7c4d21] bg-[#fffaf0] text-[#4a2c14] hover:bg-amber-100'
                          }`}
                        >
                          ボス姿
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleForm('chibi')}
                          className={`rounded-xl border-2 px-2 py-2 text-xs font-black transition-all ${
                            !isBossView
                              ? 'border-[#f0c96d] bg-gradient-to-b from-[#3f8f4e] to-[#1e542b] text-amber-50 shadow-[0_3px_0_#0d2b15]'
                              : 'border-[#7c4d21] bg-[#fffaf0] text-[#4a2c14] hover:bg-amber-100'
                          }`}
                        >
                          {hasCrown ? '👑 ゆるキャラ姿' : 'ゆるキャラ姿'}
                        </button>
                      </div>

                      {/* モーダル下部アクション */}
                      <div className="flex flex-wrap items-center justify-end gap-2 border-t-2 border-[#c5a467] pt-2.5">
                        <Link
                          href="/ranch"
                          onClick={() => playSfx('click', soundEnabled)}
                          className="rpg-btn-forest inline-flex items-center gap-1.5 px-4 py-2 text-xs font-black"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-amber-200" />
                          牧場でなでる
                        </Link>
                      </div>

                    </div>

                    {/* 右：戦績・講義名・重要キーワード一覧 */}
                    <div className="md:col-span-7">
                      <div className="space-y-2.5">
                        {/* 累計討伐数 & 記憶定着Lv */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3 py-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-black text-[#78350f]">
                              <Trophy className="h-3.5 w-3.5 text-[#b37517]" />
                              累計討伐数
                            </div>
                            <div className="text-xl font-black text-[#8f1d1d]">
                              {activeEntry.totalDefeatCount}
                              <span className="ml-1 text-xs font-black text-[#5c3a21]">
                                回
                              </span>
                            </div>
                          </div>

                          <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3 py-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-black text-[#78350f]">
                              <Star className="h-3.5 w-3.5 text-amber-500" />
                              記憶定着Lv（Leitner Box）
                            </div>
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-xl font-black text-emerald-800">
                                Lv.{activeEntry.maxLeitnerBox}
                              </span>
                              <span className="text-xs font-black text-[#5c3a21]">
                                / 5
                              </span>
                            </div>
                            <div className="mt-1 flex gap-1">
                              {[1, 2, 3, 4, 5].map((lv) => (
                                <span
                                  key={lv}
                                  className={`h-2 flex-1 rounded-full border border-[#4a2c14] ${
                                    lv <= activeEntry.maxLeitnerBox
                                      ? 'bg-emerald-500'
                                      : 'bg-[#e6ce99]'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* 討伐した講義名 */}
                        <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3 py-2">
                          <h3 className="flex items-center gap-1.5 text-xs font-black text-[#78350f]">
                            <ScrollText className="h-4 w-4 text-[#8f1d1d]" />
                            討伐した講義
                          </h3>
                          <ul className="mt-1 space-y-0.5">
                            {activeEntry.lectures.map(({ title, href }) => (
                              <li
                                key={href}
                                className="text-sm font-black text-[#2d1807]"
                              >
                                <Link href={href} className="break-words underline">・ {title} →</Link>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* 重要キーワード一覧 */}
                        <div>
                          <h3 className="flex items-center gap-1.5 text-sm font-black text-[#2d1807]">
                            <BookOpen className="h-4 w-4 text-[#8f1d1d]" />
                            対象ボスの重要キーワード一覧
                          </h3>
                          <ul className="mt-1.5 space-y-1.5">
                            {activeEntry.keyPoints.map((kp, i) => (
                              <li
                                key={i}
                                className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3 py-1.5 text-xs font-bold leading-snug text-[#2d1807]"
                              >
                                <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#4a2c14] bg-amber-300 text-[10px] font-black text-[#2d1807]">
                                  {i + 1}
                                </span>
                                {kp}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
