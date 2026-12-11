'use client';

import React from 'react';

/** 斬撃が走り抜けて消えるまでの時間 */
export const SLASH_DURATION_MS = 420;
/** 斬撃の傾き（左上→右下） */
const SLASH_ANGLE_DEG = 38;

/**
 * 敵に重ねる白い斬撃（左上から右下へ光の線が走り、少し残光を残して消える）。
 * HTMLのオーバーレイなので 3D・2D どちらの表示にも同じように重ねられる。
 * `playKey` が変わるたびに最初から再生する。`active` が false のときは何も出さない。
 */
export function SlashEffect({
  active = true,
  playKey,
  className = '',
  style,
}: {
  active?: boolean;
  playKey?: string | number;
  /** 位置と大きさ（例：'left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2'） */
  className?: string;
  /** 位置と大きさを数値で決めるとき用 */
  style?: React.CSSProperties;
}) {
  if (!active) return null;
  return (
    <div
      key={playKey}
      className={`pointer-events-none absolute ${className}`}
      style={style}
      aria-hidden="true"
    >
      <div
        className="absolute left-1/2 top-1/2 h-0 w-[150%]"
        style={{ transform: `translate(-50%, -50%) rotate(${SLASH_ANGLE_DEG}deg)` }}
      >
        {/* 残光（太くぼかした線） */}
        <div
          className="slash-glow absolute left-0 top-0 h-5 w-full rounded-full bg-white/70 blur-md"
          style={{ animationDuration: `${SLASH_DURATION_MS}ms` }}
        />
        {/* 本体（細い白い線） */}
        <div
          className="slash-line absolute left-0 top-0 h-1.5 w-full rounded-full bg-gradient-to-r from-transparent via-white to-white shadow-[0_0_10px_#fff]"
          style={{ animationDuration: `${SLASH_DURATION_MS}ms` }}
        />
      </div>
    </div>
  );
}
