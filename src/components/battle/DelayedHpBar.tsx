'use client';

import React, { useEffect, useState } from 'react';

/** 本体のゲージが縮む時間 */
const BAR_SHRINK_MS = 250;
/** 減った分の白い部分が残っている時間 */
const GHOST_HOLD_MS = 450;
/** 白い部分が縮む時間 */
const GHOST_SHRINK_MS = 500;

const toPercent = (value: number, max: number) =>
  max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

/**
 * 左端固定の横長HPバー。減るときは右から左へ縮み、減った分はいったん白く残ってから少し遅れて縮む。
 * 増えたとき（回復）は白い部分を出さずにそのまま伸びる。
 */
export function DelayedHpBar({
  value,
  max,
  fillClassName,
  trackClassName = 'bg-slate-800',
  ghostClassName = 'bg-white',
  className = '',
  style,
  ariaLabel,
  children,
}: {
  value: number;
  max: number;
  /** 本体ゲージの色（例：'bg-red-500'） */
  fillClassName: string;
  /** 空の部分の色 */
  trackClassName?: string;
  /** 減った直後に残る部分の色 */
  ghostClassName?: string;
  /** 外枠（高さ・幅・枠線など） */
  className?: string;
  /** 位置・大きさを数値で決めるとき用 */
  style?: React.CSSProperties;
  ariaLabel?: string;
  /** バーに重ねる表示（数値など） */
  children?: React.ReactNode;
}) {
  const [ghostValue, setGhostValue] = useState(value);

  useEffect(() => {
    if (value >= ghostValue) {
      setGhostValue(value);
      return;
    }
    const t = setTimeout(() => setGhostValue(value), GHOST_HOLD_MS);
    return () => clearTimeout(t);
    // ghostValue は「前回の値」として使うだけなので依存に入れない
  }, [value]);

  const ghostShrinking = ghostValue > value;

  return (
    <div
      className={`relative overflow-hidden ${trackClassName} ${className}`}
      style={style}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
    >
      <div
        className={`absolute inset-y-0 left-0 ${ghostClassName}`}
        style={{
          width: `${toPercent(ghostValue, max)}%`,
          transition: ghostShrinking ? 'none' : `width ${GHOST_SHRINK_MS}ms ease-in-out`,
        }}
      />
      <div
        className={`absolute inset-y-0 left-0 ${fillClassName}`}
        style={{
          width: `${toPercent(value, max)}%`,
          transition: `width ${BAR_SHRINK_MS}ms ease-out`,
        }}
      />
      {children}
    </div>
  );
}
