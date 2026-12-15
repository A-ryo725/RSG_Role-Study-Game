'use client';

import React from 'react';
import { ChevronRight } from 'lucide-react';

/** 階層移動（NEXT FLOOR）の演出の長さ。次がボスのときも同じ演出を出す */
export const MOB_SLIDE_DURATION_MS = 1000;
/** 次がボスのとき、NEXT FLOOR を出し始めてから WARNING を出すまでの時間（0：「NEXT FLOOR › BOSS」と同時に出す） */
export const BOSS_WARNING_DELAY_MS = 0;
/** ボス出現の WARNING 演出の長さ（globals.css の .boss-warn-* の animation-duration と合わせる） */
export const BOSS_WARNING_DURATION_MS = 2000;

export interface FloorTransitionState {
  key: number;
  kind: 'mob-slide';
  /** 「NEXT FLOOR ›」の右に出す文字（B2F / BOSS） */
  floorLabel: string;
}

export function FloorTransitionOverlay({
  transition,
}: {
  transition: FloorTransitionState | null;
}) {
  if (!transition) return null;

  return (
    <div
      key={`mob-${transition.key}`}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
      aria-hidden="true"
    >
      {/* 軽快な斜めスピードワイプ帯 */}
      <div
        className="animate-floor-slide-sweep absolute -inset-y-10 -left-12 -right-12 -skew-x-12 bg-gradient-to-r from-transparent via-[#1c1008]/88 to-transparent"
        style={{ animationDuration: `${MOB_SLIDE_DURATION_MS}ms` }}
      >
        <div className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 bg-gradient-to-b from-amber-200 via-amber-400 to-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.9)]" />
      </div>

      {/* 中央 NEXT FLOOR プレート */}
      <div
        className="animate-floor-badge-glide absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center"
        style={{ animationDuration: `${MOB_SLIDE_DURATION_MS}ms` }}
      >
        <div className="flex items-center gap-2 rounded-xl border-2 border-[#f0c96d] bg-gradient-to-r from-[#2b1708]/95 via-[#43230c]/95 to-[#2b1708]/95 px-5 py-2 shadow-[0_6px_20px_rgba(0,0,0,0.65)]">
          <span className="text-[11px] font-black tracking-[0.2em] text-amber-300">
            NEXT FLOOR
          </span>
          <ChevronRight className="h-4 w-4 text-amber-300" />
          <span className="text-lg font-black tracking-wider text-white sm:text-xl">
            {transition.floorLabel}
          </span>
        </div>
      </div>
    </div>
  );
}
