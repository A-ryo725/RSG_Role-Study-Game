'use client';

import React, { useEffect, useRef } from 'react';
import type { PlayerState } from '@/types';
import { RpgRoleAvatarIcon } from '@/components/RpgIcons';

// ===== レイド開始演出 =====
// 参加メンバーのカードが上下交互の方向からバネで集まり、全員そろったら中央に「RAID START」を出す。
// 動きは「開始からの経過秒 t の純粋な関数」で決め、毎コマ DOM の style を直接書きかえる（再レンダーしない）。

/** 演出全体の長さ（秒）。メンバー数によらず一定（オンラインはバトル画面へ移って敵・問題が出てから流す。BATTLE_INTRO_MS はその移動・読み込みの時間も含む） */
export const RAID_START_DURATION_S = 1.5;
/** 1人目のカードが入り始める時刻（秒） */
const ENTER_START_S = 0.1;
/** メンバーごとの登場のずれ（秒） */
const ENTER_STEP_S = 0.08;
/** 最後のメンバーが入り始めてから RAID START を出すまで（秒） */
const GO_AFTER_LAST_S = 0.35;
/** フェードアウトの長さ（秒）。RAID START はフェードアウトまで出したまま */
const OUT_S = 0.25;
/** カードが入ってくる距離（画面の高さに対する割合）。上下どちらから来るかはメンバーごとに交互 */
const ENTER_DISTANCE_RATIO = 0.6;
/** RAID START が出た瞬間にカードが跳ねる高さ（px） */
const HOP_PX = 8;
/** バネの硬さ・減衰（少しだけ行き過ぎて止まる） */
const SPRING_K = 360;
const SPRING_C = 24;

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const inCubic = (x: number) => x ** 3;
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const seg = (t: number, a: number, b: number, e: (x: number) => number = inOut) =>
  e(clamp((t - a) / (b - a)));

/** 0 → 1 へ向かうバネのステップ応答（閉じた式） */
function spring(t: number, k = SPRING_K, c = SPRING_C) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(k);
  const z = c / (2 * Math.sqrt(k));
  const wd = w0 * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
}

const goTime = (n: number) => ENTER_START_S + Math.max(0, n - 1) * ENTER_STEP_S + GO_AFTER_LAST_S;

export function RaidStartOverlay({
  members,
  topPx = 0,
  onDone,
}: {
  members: PlayerState[];
  /** 画面上端からの余白（ナビバーの高さ）。この下のバトル画面全体（敵ステージ＋クイズ欄）に重ねる */
  topPx?: number;
  onDone?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const readyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const titleRef = useRef<HTMLDivElement>(null);
  const lineLRef = useRef<HTMLDivElement>(null);
  const lineRRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const count = members.length;

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const go = goTime(count);
    const end = RAID_START_DURATION_S;
    const startAt = performance.now();
    const distance = window.innerHeight * ENTER_DISTANCE_RATIO;
    let raf = 0;
    let done = false;

    const draw = (t: number) => {
      const out = seg(t, end - OUT_S, end, inCubic);
      if (rootRef.current) rootRef.current.style.opacity = String(1 - out);
      const hop = -HOP_PX * Math.sin(seg(t, go - 0.05, go + 0.2) * Math.PI);
      for (let i = 0; i < count; i++) {
        const t0 = ENTER_START_S + i * ENTER_STEP_S;
        const v = spring(t - t0);
        const dir = i % 2 ? 1 : -1;
        const card = cardRefs.current[i];
        if (card) {
          card.style.opacity = t < t0 ? '0' : '1';
          card.style.transform = `translateY(${(1 - v) * dir * distance + hop}px)`;
        }
        const ready = readyRefs.current[i];
        if (ready) ready.style.opacity = String(seg(t, t0 + 0.2, t0 + 0.3));
      }
      const s = seg(t, go, go + 0.22, outExpo);
      const ex = seg(t, go + 0.05, go + 0.45, outExpo);
      if (titleRef.current) {
        titleRef.current.style.opacity = String(t > go ? clamp(s * 2) : 0);
        titleRef.current.style.transform = `scale(${1.6 - 0.6 * s})`;
      }
      for (const line of [lineLRef.current, lineRRef.current]) {
        if (line) line.style.transform = `scaleX(${t > go ? ex : 0})`;
      }
    };

    const frame = (now: number) => {
      const elapsed = (now - startAt) / 1000;
      // 動きを減らす設定では、そろった状態の1枚を出してから終わる
      draw(reduce ? go + 0.5 : elapsed);
      if (elapsed >= (reduce ? 1.2 : end)) {
        if (!done) {
          done = true;
          onDoneRef.current?.();
        }
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    draw(0);
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [count]);

  return (
    <div
      ref={rootRef}
      style={{ top: topPx }}
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-50 overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(15,8,3,0.55)_0%,rgba(15,8,3,0.85)_75%)]"
      aria-hidden="true"
    >
      {/* メンバーのカード（RAID START の上に並べる） */}
      <div className="absolute inset-x-0 bottom-[calc(50%+30px)] flex justify-center gap-2 sm:bottom-[calc(50%+48px)] sm:gap-5">
        {members.map((p, i) => {
          const isBareCrest = !p.avatarImage && (p.avatarEmoji === 'crest' || !p.avatarEmoji);
          return (
            <div key={p.id} className="flex flex-col items-center gap-1">
              <div
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                className={`relative flex h-[68px] w-12 flex-col items-center overflow-hidden rounded-lg border-2 opacity-0 shadow-[0_3px_0_rgb(0_0_0/50%)] sm:h-24 sm:w-[72px] ${
                  p.isSelf ? 'border-[#f0c96d] bg-[#2b1708]' : 'border-[#9e7738] bg-[#1f130a]'
                }`}
              >
                <span className="absolute left-1 top-0.5 font-mono text-[8px] font-bold text-amber-200/60 sm:text-[9px]">
                  {i + 1}
                </span>
                <div
                  className={`mt-3 flex h-7 w-7 items-center justify-center overflow-hidden sm:mt-4 sm:h-10 sm:w-10 ${
                    isBareCrest ? '' : 'rounded-md border-2 border-[#2d1807] p-0.5'
                  }`}
                  style={isBareCrest ? undefined : { backgroundColor: p.avatarColor }}
                >
                  <RpgRoleAvatarIcon roleId={p.avatarEmoji} customImage={p.avatarImage} className="h-full w-full" />
                </div>
                <div className="mt-1 w-full truncate px-0.5 text-center text-[9px] font-black leading-tight text-amber-50 sm:text-[11px]">
                  {p.name}
                </div>
                {/* 下端の色帯（各メンバーの色） */}
                <div className="absolute inset-x-0 bottom-0 h-1.5 sm:h-2" style={{ backgroundColor: p.avatarColor }} />
              </div>
              <div
                ref={(el) => {
                  readyRefs.current[i] = el;
                }}
                className="font-mono text-[9px] font-bold tracking-wider text-amber-300 opacity-0 sm:text-[10px]"
              >
                READY
              </div>
            </div>
          );
        })}
      </div>

      {/* 中央の RAID START と左右に伸びる線 */}
      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center">
        <div
          ref={lineLRef}
          className="h-0.5 w-10 origin-right bg-[#f0c96d] sm:h-[3px] sm:w-24"
          style={{ transform: 'scaleX(0)' }}
        />
        <div
          ref={titleRef}
          className="mx-3 whitespace-nowrap text-3xl font-black tracking-wider text-[#f0c96d] opacity-0 [text-shadow:0_0_16px_rgba(251,191,36,0.6),0_3px_0_#2d1807] sm:mx-5 sm:text-5xl lg:text-6xl"
        >
          RAID START
        </div>
        <div
          ref={lineRRef}
          className="h-0.5 w-10 origin-left bg-[#f0c96d] sm:h-[3px] sm:w-24"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>
    </div>
  );
}
