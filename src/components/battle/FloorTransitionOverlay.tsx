'use client';

import React from 'react';
import { ChevronRight, Swords } from 'lucide-react';

export const MOB_SLIDE_DURATION_MS = 620;
export const BOSS_DOOR_DURATION_MS = 950;
export const BOSS_DOOR_WARNING_DELAY_MS = 520;

export interface FloorTransitionState {
  key: number;
  kind: 'mob-slide' | 'boss-door';
  floorLabel: string;
}

export function FloorTransitionOverlay({
  transition,
}: {
  transition: FloorTransitionState | null;
}) {
  if (!transition) return null;

  if (transition.kind === 'mob-slide') {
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

  return (
    <div
      key={`boss-door-${transition.key}`}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
      aria-hidden="true"
    >
      {/* 左側のボス扉 */}
      <div
        className="animate-boss-door-left absolute inset-y-0 left-0 w-1/2 border-r-[3px] border-[#f0c96d] bg-gradient-to-br from-[#3b0b0d] via-[#21090c] to-[#12060a] shadow-[8px_0_24px_rgba(0,0,0,0.8)]"
        style={{ animationDuration: `${BOSS_DOOR_DURATION_MS}ms` }}
      >
        <div className="absolute inset-3 rounded-lg border-2 border-[#b48332]/75 bg-gradient-to-b from-[#521216]/75 to-[#1f0709]/85" />
        <div className="absolute right-4 top-1/2 h-16 w-2.5 -translate-y-1/2 rounded-full border border-amber-200/80 bg-gradient-to-b from-amber-300 to-amber-600 shadow-[0_0_8px_rgba(251,191,36,0.65)]" />
        <span className="absolute left-5 top-5 h-2.5 w-2.5 rounded-full bg-amber-300/80 shadow" />
        <span className="absolute bottom-5 left-5 h-2.5 w-2.5 rounded-full bg-amber-300/80 shadow" />
      </div>

      {/* 右側のボス扉 */}
      <div
        className="animate-boss-door-right absolute inset-y-0 right-0 w-1/2 border-l-[3px] border-[#f0c96d] bg-gradient-to-bl from-[#3b0b0d] via-[#21090c] to-[#12060a] shadow-[-8px_0_24px_rgba(0,0,0,0.8)]"
        style={{ animationDuration: `${BOSS_DOOR_DURATION_MS}ms` }}
      >
        <div className="absolute inset-3 rounded-lg border-2 border-[#b48332]/75 bg-gradient-to-b from-[#521216]/75 to-[#1f0709]/85" />
        <div className="absolute left-4 top-1/2 h-16 w-2.5 -translate-y-1/2 rounded-full border border-amber-200/80 bg-gradient-to-b from-amber-300 to-amber-600 shadow-[0_0_8px_rgba(251,191,36,0.65)]" />
        <span className="absolute right-5 top-5 h-2.5 w-2.5 rounded-full bg-amber-300/80 shadow" />
        <span className="absolute bottom-5 right-5 h-2.5 w-2.5 rounded-full bg-amber-300/80 shadow" />
      </div>

      {/* 中央 BOSS FLOOR 紋章 */}
      <div
        className="animate-boss-door-crest absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border-[3px] border-[#f5d076] bg-gradient-to-b from-[#7f1d1d] to-[#3b0a0c] px-6 py-3 text-center shadow-[0_0_28px_rgba(245,158,11,0.55)]"
        style={{ animationDuration: `${BOSS_DOOR_DURATION_MS}ms` }}
      >
        <Swords className="h-6 w-6 text-amber-200" />
        <span className="whitespace-nowrap text-sm font-black tracking-[0.22em] text-amber-100 sm:text-base">
          {transition.floorLabel}
        </span>
      </div>
    </div>
  );
}
